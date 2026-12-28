/**
 * What a company page must do for a browser: answer 200, allow the call (CORS) and hold jobs the adapter can read.
 * Apart from the live test, so that a unit test can show that it fails for a board that is down.
 */
import { expect } from 'vitest';
import type { JobSource } from '../../src/jobs/sources/source';

const ORIGIN = 'https://example.github.io';

export async function expectReadableCompanyPage(source: JobSource, ask: typeof fetch = fetch): Promise<void> {
  const response = await ask(source.urls({ terms: [] })[0] ?? '', { headers: { Origin: ORIGIN } });
  // An error page can be JSON with open CORS too, and it reads as "no jobs": without these two checks it passed.
  expect(response.status).toBe(200);
  expect([ORIGIN, '*']).toContain(response.headers.get('access-control-allow-origin'));
  const jobs = source.parse(await response.json());
  expect(jobs.length).toBeGreaterThan(0);
  for (const job of jobs) {
    expect(job.url).toMatch(/^https?:/);
    expect(job.description.length).toBeGreaterThan(50);
  }
}
