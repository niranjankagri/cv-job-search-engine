/**
 * The app's optional server: serves the page and does what a page cannot do itself (server/relays.ts,
 * server/assistant.ts). It has no database and no accounts; it keeps job lists in memory for an hour and nothing else.
 *
 *   GET  /api/info                 what this server offers
 *   GET  /api/jobs?url=...         asks one of the known job services
 *   POST /api/assistant            { task, input } -> { text }, with the header X-Access-Code
 *   GET  /healthz                  for the host's health check
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { MAX_INPUT } from '../src/ai/assistant';
import { HttpError, type HttpClient } from '../src/jobs/http';
import type { ServerInfo } from '../src/jobs/relay';
import { RateLimitError } from '../src/jobs/retry';
import { AssistantFailure, isTask, type Complete } from './assistant';
import type { Config } from './config';
import { AnswerCache, Limiter } from './limits';
import { relayFor } from './relays';
import type { StaticFile } from './static-files';

const MINUTE = 60_000;
const MAX_BODY = 64_000;

export interface ServerParts {
  readonly config: Config;
  readonly files: ReadonlyMap<string, StaticFile>;
  /** Network access for the job services. */
  readonly http: HttpClient;
  readonly complete?: Complete;
  readonly now?: () => number;
}

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Compared in constant time, so that the time it takes says nothing about the code. */
const sameSecret = (a: string, b: string): boolean => {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
};

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_BODY) throw new Refusal(413, 'That text is too long.');
    parts.push(part);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (typeof body === 'object' && body) return body as Record<string, unknown>;
  } catch {
    // Said below.
  }
  throw new Refusal(400, 'That is not JSON.');
}

export function createApp({ config, files, http, complete, now = Date.now }: ServerParts): RequestListener {
  const answers = new AnswerCache(60 * MINUTE, 100, now);
  const searches = new Limiter(120, MINUTE, now);
  const tries = new Limiter(20, 10 * MINUTE, now);
  const daily = new Limiter(config.assistantPerDay, 24 * 60 * MINUTE, now);
  const info: ServerInfo = {
    adzuna: !!config.adzuna,
    ...(config.assistant && complete ? { assistant: 'Claude (Anthropic)' } : {}),
  };

  // The host's proxy adds the caller's address at the end; what stands before it, the caller can invent.
  const callerOf = (request: IncomingMessage): string =>
    String(request.headers['x-forwarded-for'] ?? '')
      .split(',')
      .at(-1)
      ?.trim() ||
    (request.socket.remoteAddress ?? '');

  const jobs = async (address: string, caller: string): Promise<unknown> => {
    const ask = relayFor(address, config);
    if (!ask) throw new Refusal(400, 'This server does not ask that address.');
    if (!searches.allow(caller)) throw new Refusal(429, 'Too many searches. Try again in a minute.');
    try {
      return await answers.get(address, () => ask(http));
    } catch (error) {
      const busy = error instanceof RateLimitError || (error instanceof HttpError && error.status === 429);
      // 404 for a company that is not there; other failures are the service's.
      const missing = error instanceof HttpError && error.status === 404;
      throw new Refusal(busy ? 429 : missing ? 404 : 502, 'The job service did not answer.');
    }
  };

  const assist = async (request: IncomingMessage, caller: string): Promise<unknown> => {
    if (!config.assistant || !complete) throw new Refusal(404, 'This server has no language model.');
    if (!tries.allow(caller)) throw new Refusal(429, 'Too many requests. Try again in ten minutes.');
    if (!sameSecret(String(request.headers['x-access-code'] ?? ''), config.assistant.accessCode)) {
      throw new Refusal(401, 'The access code is not right. Check it in Settings.');
    }
    const { task, input } = await readJson(request);
    if (!isTask(task) || typeof input !== 'string' || !input.trim()) throw new Refusal(400, 'Nothing to work on.');
    if (!daily.allow('all')) throw new Refusal(429, 'The language model has reached its limit for today.');
    return { text: await complete(task, input.slice(0, MAX_INPUT)) };
  };

  const api = async (request: IncomingMessage, url: URL): Promise<unknown> => {
    const caller = callerOf(request);
    const route = `${request.method} ${url.pathname}`;
    if (route === 'GET /api/info') return info;
    if (route === 'GET /api/jobs') return jobs(url.searchParams.get('url') ?? '', caller);
    if (route === 'POST /api/assistant') return assist(request, caller);
    throw new Refusal(404, 'Not found.');
  };

  const json = (response: ServerResponse, status: number, body: unknown): void => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  };

  const page = (request: IncomingMessage, response: ServerResponse, path: string): void => {
    const file = files.get(path);
    if (!file || (request.method !== 'GET' && request.method !== 'HEAD')) {
      json(response, file ? 405 : 404, { error: file ? 'Not allowed.' : 'Not found.' });
      return;
    }
    const zip = /\bgzip\b/.test(String(request.headers['accept-encoding'] ?? ''));
    const body = zip ? file.gzip : file.plain;
    response.writeHead(200, {
      'Content-Type': file.type,
      'Content-Length': body.length,
      'Cache-Control': file.forever ? 'public, max-age=31536000, immutable' : 'no-cache',
      Vary: 'Accept-Encoding',
      ...(zip ? { 'Content-Encoding': 'gzip' } : {}),
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  };

  return (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    // The rest of the policy is in index.html; this part only works as a header.
    response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    response.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const target = `http://server${request.url ?? '/'}`;
    if (!URL.canParse(target)) return json(response, 400, { error: 'Not found.' });
    const url = new URL(target);
    if (url.pathname === '/healthz') return json(response, 200, { ok: true });
    if (!url.pathname.startsWith('/api/')) return page(request, response, url.pathname);

    const { origin } = request.headers;
    response.setHeader('Vary', 'Origin');
    if (origin && config.allowedOrigins.includes(origin)) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Access-Code');
      response.setHeader('Access-Control-Max-Age', '86400');
    }
    if (request.method === 'OPTIONS') {
      response.writeHead(204).end();
      return;
    }
    api(request, url).then(
      (body) => json(response, 200, body),
      (error: unknown) => {
        const known = error instanceof Refusal || error instanceof AssistantFailure;
        if (!known) console.error(error);
        json(response, known ? error.status : 500, { error: known ? error.message : 'Something went wrong.' });
      },
    );
  };
}
