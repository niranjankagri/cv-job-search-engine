/**
 * Contract tests against the real job boards (weekly in CI, `npm run test:live` by hand).
 * They check what the adapters rely on: the board answers, sends CORS for browsers, and its response still parses
 * into jobs with the fields the scorer needs. A failure here means a board changed its API.
 */
import { describe, expect, it } from 'vitest';
import { fetchJson } from '../../src/jobs/http';
import { createSource, SOURCE_IDS } from '../../src/jobs/source-factory';

describe.each(SOURCE_IDS)('%s (live)', (id) => {
  const source = createSource(id);
  const url = source.urls({ terms: ['engineer'] })[0] ?? '';

  it('allows calls from a browser page (CORS)', async () => {
    const response = await fetch(url, { headers: { Origin: 'https://example.github.io' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('returns jobs the adapter can read', async () => {
    const jobs = source.parse(await fetchJson(30_000)(url));
    expect(jobs.length).toBeGreaterThan(0);
    const complete = jobs.filter(
      (j) => j.title && j.url.startsWith('https://') && j.description.length > 50 && j.postedAt,
    );
    // A few odd postings are fine; most must have everything.
    expect(complete.length / jobs.length).toBeGreaterThan(0.8);
  });
});
