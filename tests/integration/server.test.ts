/** The server, over real HTTP on a free port; the job services and the language model behind it are fakes. */
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type ServerParts } from '../../server/app';
import { AssistantFailure } from '../../server/assistant';
import { readConfig } from '../../server/config';
import { AssistantError, ServerAssistant } from '../../src/ai/assistant';
import { fetchJson, HttpError, type HttpClient } from '../../src/jobs/http';
import { relayingClient } from '../../src/jobs/relay';
import { RateLimitError } from '../../src/jobs/retry';

const CODE = 'correct-horse';
const KEYS = {
  ADZUNA_APP_ID: 'my-id',
  ADZUNA_APP_KEY: 'my-key',
  ANTHROPIC_API_KEY: 'not-a-real-key',
  ACCESS_CODE: CODE,
  ALLOWED_ORIGINS: 'https://me.github.io',
};
const file = { type: 'text/html', plain: Buffer.from('page'), gzip: Buffer.from('zip'), forever: false };

let server: Server | undefined;
afterEach(() => new Promise((done) => (server ? server.close(done) : done(undefined))));

/**
 * Not port 0: some systems then choose a low port that fetch refuses as unsafe (6000 and others: "bad port").
 * There are none of those above 20000.
 */
async function listening(app: RequestListener): Promise<Server> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = createServer(app);
    const port = 20_000 + Math.floor(Math.random() * 10_000);
    const ok = await new Promise<boolean>((done) => {
      candidate.once('error', () => done(false));
      candidate.listen(port, '127.0.0.1', () => done(true));
    });
    if (ok) return candidate;
  }
  throw new Error('No free port found');
}

async function start(env: Record<string, string> = KEYS, parts: Partial<ServerParts> = {}): Promise<string> {
  const app = createApp({
    config: readConfig(env),
    files: new Map([['/', file]]),
    http: async () => ({}),
    complete: async (task, input) => `${task}: ${input}`,
    ...parts,
  });
  server = await listening(app);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}

const jobs = (base: string, url: string, init?: RequestInit) =>
  fetch(`${base}api/jobs?url=${encodeURIComponent(url)}`, init);
const ask = (base: string, body: unknown, headers: Record<string, string> = { 'X-Access-Code': CODE }) =>
  fetch(`${base}api/assistant`, { method: 'POST', headers, body: JSON.stringify(body) });

describe('what the server offers', () => {
  it('names only what it has keys for, and never the keys', async () => {
    const full = await (await fetch(`${await start()}api/info`)).text();
    expect(JSON.parse(full)).toEqual({ adzuna: true, assistant: 'Claude (Anthropic)' });
    server?.close();
    expect(await (await fetch(`${await start({})}api/info`)).json()).toEqual({ adzuna: false });
  });

  it('offers no language model without a proper access code', () => {
    expect(readConfig({ ANTHROPIC_API_KEY: 'k' }).assistant).toBeUndefined();
    expect(readConfig({ ANTHROPIC_API_KEY: 'k', ACCESS_CODE: 'short' }).assistant).toBeUndefined();
    expect(readConfig({ ANTHROPIC_API_KEY: 'k', ACCESS_CODE: CODE }).assistant?.model).toBe('claude-opus-5-6');
    expect(readConfig({ ASSISTANT_PER_DAY: '0' }).assistantPerDay).toBe(0);
    expect(readConfig({ ASSISTANT_PER_DAY: 'many' }).assistantPerDay).toBe(100);
  });
});

describe('asking job services', () => {
  it.each([
    'http://himalayas.app/jobs/api/search?q=x',
    'https://himalayas.app/other',
    'https://himalayas.app.evil.example/jobs/api/search?q=x',
    'https://evil.example/?https://himalayas.app/jobs/api/search',
    'https://user@himalayas.app/jobs/api/search',
    'https://himalayas.app:8443/jobs/api/search',
    'http://169.254.169.254/latest/meta-data',
    'https://localhost/',
    'https://a.wd1.myworkdayjobs.com/wday/cxs/other/site/jobs',
    'https://api.adzuna.com/v1/api/jobs/de/history',
    'file:///etc/passwd',
    'not an address',
    '',
  ])('refuses %s without asking anyone', async (address) => {
    const http = vi.fn<HttpClient>(async () => ({}));
    const response = await jobs(await start(KEYS, { http }), address);
    expect(response.status).toBe(400);
    expect(http).not.toHaveBeenCalled();
  });

  it('builds the request from the checked parts only, and shares one answer', async () => {
    const http = vi.fn<HttpClient>(async () => ({ jobs: [] }));
    const base = await start(KEYS, { http });
    const address = 'https://himalayas.app/jobs/api/search?q=QA%20Engineer&callback=x';
    await Promise.all([jobs(base, address), jobs(base, address)]);
    expect(http.mock.calls).toEqual([['https://himalayas.app/jobs/api/search?q=QA+Engineer']]);
  });

  it('adds the Adzuna key on the way out and gives nothing of it back', async () => {
    const http = vi.fn<HttpClient>(async () => ({ results: [{ id: 1 }], mean: 5, __CLASS__: 'x' }));
    const base = await start(KEYS, { http });
    const address = 'https://api.adzuna.com/v1/api/jobs/de/search/1?what=QA&where=Berlin';
    const text = await (await jobs(base, address)).text();
    expect(http.mock.calls[0]?.[0]).toMatch(/app_id=my-id&app_key=my-key&.*what=QA&where=Berlin/);
    expect(JSON.parse(text)).toEqual({ country: 'de', results: [{ id: 1 }] });
    server?.close();
    expect((await jobs(await start({}, { http }), address)).status).toBe(400);
  });

  it('Workday: searches, then reads the postings; one that fails is left out', async () => {
    const asked: unknown[] = [];
    const http: HttpClient = async (url, options) => {
      asked.push([url, options?.body]);
      if (url.endsWith('/jobs')) {
        const paths = ['/job/Berlin/A_1', '/job/Berlin/B_2', '/../../../../secret'];
        return { jobPostings: paths.map((externalPath) => ({ externalPath })) };
      }
      if (url.endsWith('B_2')) throw new HttpError(url, 500);
      return { jobPostingInfo: { title: 'A' }, similarJobs: [] };
    };
    const base = await start(KEYS, { http });
    const response = await jobs(base, 'https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/careers/jobs?searchText=QA');
    expect(await response.json()).toEqual({ jobs: [{ title: 'A' }] });
    const site = 'https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/careers';
    expect(asked).toEqual([
      [`${site}/jobs`, { appliedFacets: {}, limit: 20, offset: 0, searchText: 'QA' }],
      [`${site}/job/Berlin/A_1`, undefined],
      [`${site}/job/Berlin/B_2`, undefined],
    ]);
  });

  it('SmartRecruiters: reads each posting and leaves out the recruiter', async () => {
    const http: HttpClient = async (url) =>
      url.includes('?') ? { content: [{ id: '7' }] } : { id: '7', name: 'Tester', creator: { name: 'Someone' } };
    const base = await start(KEYS, { http });
    const response = await jobs(base, 'https://api.smartrecruiters.com/v1/companies/Acme/postings?q=QA');
    expect(await response.json()).toEqual({ content: [{ id: '7', name: 'Tester' }] });
  });

  it('fails when no posting could be read, instead of saying there are none', async () => {
    const http: HttpClient = async (url) => {
      if (url.includes('?')) return { content: [{ id: '7' }] };
      throw new HttpError(url, 500);
    };
    const base = await start(KEYS, { http });
    expect((await jobs(base, 'https://api.smartrecruiters.com/v1/companies/Acme/postings?q=QA')).status).toBe(502);
  });

  it.each([
    [new RateLimitError('himalayas.app', 5), 429],
    [new HttpError('https://himalayas.app', 404), 404],
    [new HttpError('https://himalayas.app', 500), 502],
    [new TypeError('fetch failed'), 502],
  ])('the page learns what went wrong: %s -> %i, named after the service', async (failure, status) => {
    const base = await start(KEYS, { http: () => Promise.reject(failure) });
    const http = relayingClient(fetchJson(), base);
    await expect(http('https://himalayas.app/jobs/api/search?q=x')).rejects.toMatchObject({
      status,
      message: `HTTP ${status} from himalayas.app`,
    });
  });

  it('limits searches per caller', async () => {
    const base = await start();
    const from = (caller: string) =>
      jobs(base, 'https://himalayas.app/jobs/api/search?q=x', { headers: { 'X-Forwarded-For': `made-up, ${caller}` } });
    const answers = await Promise.all(Array.from({ length: 125 }, () => from('1.1.1.1')));
    expect(answers.filter((r) => r.status === 429)).toHaveLength(5);
    expect((await from('2.2.2.2')).status).toBe(200);
  });
});

describe('language model', () => {
  it('needs the access code', async () => {
    const complete = vi.fn(async () => 'x');
    const base = await start(KEYS, { complete });
    const body = { task: 'improve-letter', input: 'Dear' };
    expect((await ask(base, body, {})).status).toBe(401);
    expect((await ask(base, body, { 'X-Access-Code': 'wrong' })).status).toBe(401);
    expect(complete).not.toHaveBeenCalled();
    expect(await (await ask(base, body)).json()).toEqual({ text: 'x' });
  });

  it('does the tasks of the app only', async () => {
    const base = await start();
    for (const task of ['write-a-poem', 'toString', '__proto__', undefined])
      expect((await ask(base, { task, input: 'x' })).status).toBe(400);
    expect((await ask(base, { task: 'improve-letter', input: ' ' })).status).toBe(400);
    expect((await ask(base, 'text')).status).toBe(400);
    expect((await ask(base, { task: 'improve-letter', input: 'x'.repeat(70_000) })).status).toBe(413);
  });

  it('stops guessing of the code, and stops at the daily limit', async () => {
    const base = await start({ ...KEYS, ASSISTANT_PER_DAY: '1' });
    const body = { task: 'improve-letter', input: 'x' };
    expect((await ask(base, body)).status).toBe(200);
    const over = await ask(base, body);
    expect([over.status, await over.json()]).toEqual([429, { error: expect.stringContaining('limit for today') }]);
    for (let i = 0; i < 18; i += 1) expect((await ask(base, body, {})).status).toBe(401);
    expect((await ask(base, body)).status).toBe(429);
  });

  it('is there for the page, which shows the reason of a failure', async () => {
    const complete = vi.fn(async () => 'Better');
    const base = await start(KEYS, { complete });
    let code = '';
    const assistant = new ServerAssistant(base, () => code);
    expect(await assistant.isAvailable()).toBe(false);
    code = CODE;
    expect(await assistant.isAvailable()).toBe(true);
    expect(await assistant.complete('improve-letter', 'x')).toBe('Better');
    complete.mockRejectedValueOnce(new AssistantFailure('It is busy.', 503));
    await expect(assistant.complete('improve-letter', 'x')).rejects.toEqual(new AssistantError('It is busy.'));
  });

  it('says nothing about unexpected errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const base = await start(KEYS, { complete: () => Promise.reject(new Error('secret detail')) });
    const response = await ask(base, { task: 'improve-letter', input: 'x' });
    expect([response.status, await response.json()]).toEqual([500, { error: 'Something went wrong.' }]);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('pages and other sites', () => {
  it('serves the page, packed when the browser can, and nothing else', async () => {
    const base = await start();
    const packed = await fetch(base, { headers: { 'Accept-Encoding': 'identity' } });
    expect(await packed.text()).toBe('page');
    expect(packed.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    for (const path of ['package.json', '..%2fpackage.json', 'api/unknown'])
      expect((await fetch(base + path)).status).toBe(404);
    expect((await fetch(base, { method: 'DELETE' })).status).toBe(405);
    expect(await (await fetch(`${base}healthz`)).json()).toEqual({ ok: true });
  });

  it('lets only the named site use it from a browser', async () => {
    const base = await start();
    const allowed = async (origin: string, method = 'GET') =>
      (await fetch(`${base}api/info`, { method, headers: { Origin: origin } })).headers.get(
        'access-control-allow-origin',
      );
    expect(await allowed('https://me.github.io')).toBe('https://me.github.io');
    expect(await allowed('https://me.github.io', 'OPTIONS')).toBe('https://me.github.io');
    expect(await allowed('https://evil.example')).toBeNull();
  });
});
