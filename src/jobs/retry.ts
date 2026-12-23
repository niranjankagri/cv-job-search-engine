/**
 * Retries around an HttpClient (decorator).
 *
 * A failed connection or a server error is tried once more after a short pause. "Too many requests" (429) is not:
 * asking again at once would make it worse, so that board is left alone for a while and the page says so.
 */
import { HttpError, type HttpClient } from './http';

export class RateLimitError extends Error {
  constructor(host: string, minutes: number) {
    super(`${host} asks for fewer requests; try again in ${minutes} minute${minutes === 1 ? '' : 's'}`);
    this.name = 'RateLimitError';
  }
}

export interface RetryOptions {
  readonly pauseMs?: number;
  readonly restMs?: number;
  readonly now?: () => number;
  readonly wait?: (ms: number) => Promise<void>;
}

const mayRecover = (error: unknown): boolean =>
  error instanceof HttpError ? error.status >= 500 : error instanceof TypeError;

export function retryingClient(inner: HttpClient, options: RetryOptions = {}): HttpClient {
  const { pauseMs = 1000, restMs = 5 * 60_000, now = Date.now } = options;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const restUntil = new Map<string, number>();
  return async (url, request) => {
    const { host } = new URL(url);
    const left = (restUntil.get(host) ?? 0) - now();
    if (left > 0) throw new RateLimitError(host, Math.ceil(left / 60_000));
    const ask = async () => {
      try {
        return await inner(url, request);
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 429) throw error;
        restUntil.set(host, now() + restMs);
        throw new RateLimitError(host, Math.ceil(restMs / 60_000));
      }
    };
    try {
      return await ask();
    } catch (error) {
      if (!mayRecover(error) || request?.signal?.aborted) throw error;
      await wait(pauseMs);
      return ask();
    }
  };
}
