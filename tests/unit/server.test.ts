import Anthropic from '@anthropic-ai/sdk';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { AssistantFailure, claude } from '../../server/assistant';
import { AnswerCache, Limiter } from '../../server/limits';
import { loadFiles } from '../../server/static-files';

describe('limits', () => {
  it('counts per caller and starts again in the next window', () => {
    let time = 0;
    const limiter = new Limiter(2, 1000, () => time);
    expect([limiter.allow('a'), limiter.allow('a'), limiter.allow('a'), limiter.allow('b')]).toEqual([
      true,
      true,
      false,
      true,
    ]);
    time = 1000;
    expect(limiter.allow('a')).toBe(true);
  });

  it('keeps answers for a while, but no failures, and not too many', async () => {
    let time = 0;
    const cache = new AnswerCache(1000, 2, () => time);
    const ask = vi.fn(async () => 'x');
    await cache.get('a', ask);
    await cache.get('a', ask);
    expect(ask).toHaveBeenCalledTimes(1);
    time = 1001;
    await cache.get('a', ask);
    expect(ask).toHaveBeenCalledTimes(2);
    await expect(cache.get('bad', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    await cache.get('bad', ask);
    await cache.get('c', ask);
    await cache.get('a', ask);
    expect(ask).toHaveBeenCalledTimes(5);
  });
});

describe('language model of Anthropic', () => {
  const settings = { apiKey: 'x', accessCode: 'x', model: 'claude-opus-5-6' };
  const answering = (answer: () => Promise<unknown>) => {
    const create = vi.fn(answer);
    return { create, client: { beta: { messages: { create } } } as unknown as Anthropic };
  };

  it('sends the instructions of the app and the text apart from each other', async () => {
    const { create, client } = answering(async () => ({
      stop_reason: 'end_turn',
      content: [{ type: 'thinking' }, { type: 'text', text: 'Better' }],
    }));
    expect(await claude(settings, client)('improve-letter', 'Dear Sir')).toBe('Better');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'claude-opus-5-6',
        system: expect.stringContaining('Improve the wording of this cover letter'),
        messages: [{ role: 'user', content: 'Dear Sir' }],
        fallbacks: 'default',
      }),
    );
    await claude({ ...settings, model: 'claude-haiku-5-5' }, client)('improve-letter', 'Dear Sir');
    expect(create).toHaveBeenLastCalledWith(expect.not.objectContaining({ fallbacks: 'default' }));
  });

  it.each([
    [async () => ({ stop_reason: 'refusal', content: [] }), 422],
    [async () => ({ stop_reason: 'max_tokens', content: [] }), 422],
    [() => Promise.reject(new Anthropic.AuthenticationError(401, {}, 'bad key abc', new Headers())), 502],
    [() => Promise.reject(new Anthropic.RateLimitError(429, {}, 'slow down', new Headers())), 503],
    [() => Promise.reject(new Anthropic.InternalServerError(500, {}, 'oops', new Headers())), 502],
    [() => Promise.reject(new Error('socket')), 502],
  ])('explains failure %#', async (answer, status) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = await claude(settings, answering(answer).client)('improve-letter', 'My text').catch((e) => e);
    expect(failure).toBeInstanceOf(AssistantFailure);
    expect(failure.status).toBe(status);
    expect(failure.message).not.toMatch(/abc|oops|socket/);
    expect(JSON.stringify(log.mock.calls)).not.toContain('My text');
    log.mockRestore();
  });
});

describe('files of the page', () => {
  it('are read once, packed, and the start page learns about the server', () => {
    const folder = mkdtempSync(join(tmpdir(), 'cv-job-search-'));
    try {
      expect(() => loadFiles(folder)).toThrow('npm run build');
      mkdirSync(join(folder, 'assets'));
      writeFileSync(join(folder, 'index.html'), '<head><title>x</title></head>');
      writeFileSync(join(folder, 'assets', 'a-1.js'), 'let a;');
      const files = loadFiles(folder);
      expect([...files.keys()].sort()).toEqual(['/', '/assets/a-1.js', '/index.html']);
      expect(files.get('/')?.plain.toString()).toContain('<meta name="app-server" content="./" />');
      const script = files.get('/assets/a-1.js');
      expect(script).toMatchObject({ forever: true, type: 'text/javascript; charset=utf-8' });
      expect(gunzipSync(script?.gzip ?? Buffer.alloc(0)).toString()).toBe('let a;');
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});
