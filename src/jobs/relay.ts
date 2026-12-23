/**
 * Some services answer programs but not web pages (they send no CORS header), and Adzuna wants a key that a page cannot
 * keep secret. When the app has a server (server/), these requests go through it. The adapters do not notice: they ask
 * for the service's own address, and this HttpClient around the real one takes the detour.
 */
import { HttpError, type HttpClient } from './http';

/** What the server says about itself (GET /api/info). */
export interface ServerInfo {
  /** The server has a key for Adzuna. */
  readonly adzuna: boolean;
  /** Name of the language model it offers, if any. */
  readonly assistant?: string;
}

/** Services that need the server. The server has its own, stricter list of addresses. */
export const needsServer = (url: string): boolean =>
  /^(?:himalayas\.app|www\.workingnomads\.com|api\.adzuna\.com|api\.smartrecruiters\.com|[\w-]+\.wd\d+\.myworkdayjobs\.com)$/.test(
    new URL(url).host,
  );

export function relayingClient(inner: HttpClient, server: string): HttpClient {
  return async (url, options) => {
    if (!needsServer(url)) return inner(url, options);
    try {
      return await inner(`${new URL('api/jobs', server)}?url=${encodeURIComponent(url)}`, options);
    } catch (error) {
      // Named after the service, so that "too many requests" rests that service and not the whole server.
      throw error instanceof HttpError ? new HttpError(url, error.status) : error;
    }
  };
}
