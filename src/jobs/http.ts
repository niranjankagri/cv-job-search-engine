/**
 * The one place that talks to the network. Sources get an HttpClient instead of calling fetch themselves, so unit
 * tests hand them recorded responses and the cache can sit in between.
 */
export type HttpClient = (url: string) => Promise<unknown>;

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`HTTP ${status} from ${new URL(url).host}`);
    this.name = 'HttpError';
  }
}

/** fetch() with a timeout and a JSON body. No cookies or credentials are sent: the boards are public. */
export function fetchJson(timeoutMs = 20_000, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): HttpClient {
  return async (url) => {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(timeoutMs),
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new HttpError(url, response.status);
    return response.json();
  };
}
