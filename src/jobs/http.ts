/**
 * The one place that talks to the network. Sources get an HttpClient instead of calling fetch themselves, so unit
 * tests hand them recorded responses, and the cache and the retries (both HttpClients around another one) can sit in
 * between.
 */
export interface HttpOptions {
  /** Stops the request, for a search that the user has replaced by a newer one. */
  readonly signal?: AbortSignal;
  /** Ask the board even when a recent answer is kept. */
  readonly fresh?: boolean;
  /** Sent as JSON in a POST request; without it the request is a GET. */
  readonly body?: unknown;
}

export type HttpClient = (url: string, options?: HttpOptions) => Promise<unknown>;

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`HTTP ${status} from ${new URL(url).host}`);
    this.name = 'HttpError';
  }
}

/**
 * fetch() with a timeout; the body is JSON, or text for a feed (RSS). No cookies or credentials are sent: the boards
 * are public.
 */
export function fetchJson(timeoutMs = 20_000, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): HttpClient {
  return async (url, { signal, body } = {}) => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const response = await fetchImpl(url, {
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      credentials: 'omit',
      headers: {
        Accept: 'application/json, application/rss+xml;q=0.9',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new HttpError(url, response.status);
    return response.headers.get('content-type')?.includes('xml') ? response.text() : response.json();
  };
}
