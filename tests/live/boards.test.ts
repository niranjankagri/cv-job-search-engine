/**
 * Contract tests against the real job boards (weekly in CI, `npm run test:live` by hand).
 * They check what the adapters rely on: the board answers, sends CORS for browsers, and its response still parses
 * into jobs with the fields the scorer needs. A failure here means a board changed its API or is down; a board that
 * shows GitHub's servers a bot check is skipped there, with a warning (ask-board.ts).
 */
import { describe, expect, it } from 'vitest';
import { readConfig } from '../../server/config';
import { relayFor } from '../../server/relays';
import { fetchJson } from '../../src/jobs/http';
import { KNOWN_COMPANIES } from '../../src/jobs/company-catalog';
import { createSource, SOURCE_IDS } from '../../src/jobs/source-factory';
import { COMPANY_PLATFORMS, CompanyBoardSource } from '../../src/jobs/sources/company-boards';
import type { CompanyPlatform } from '../../src/model/types';
import { liveTest } from './ask-board';
import { expectReadableCompanyPage } from './company-contract';

/** Longer than three tries and the pauses between them. */
const PATIENCE_MS = 80_000;

const viaServer = SOURCE_IDS.filter((id) => createSource(id).info.needs);

/** Boards that a page may ask itself. */
describe.each(SOURCE_IDS.filter((id) => !viaServer.includes(id)))('%s (live)', (id) => {
  const source = createSource(id);
  const url = source.urls({ terms: ['engineer'] })[0] ?? '';

  it(
    'allows calls from a browser page (CORS)',
    liveTest(async (ask) => {
      const response = await ask(url, { headers: { Origin: 'https://example.github.io' } });
      expect(response.status).toBe(200);
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
    }),
  );

  it(
    'returns jobs the adapter can read',
    liveTest(async (ask) => {
      const jobs = source.parse(await fetchJson(PATIENCE_MS, ask)(url));
      expect(jobs.length).toBeGreaterThan(0);
      const complete = jobs.filter(
        (j) => j.title && j.url.startsWith('https://') && j.description.length > 50 && j.postedAt,
      );
      // A few odd postings are fine; most must have everything.
      expect(complete.length / jobs.length).toBeGreaterThan(0.8);
    }),
  );
});

/** Boards that need the server: the same request the server makes. Adzuna only where a key is set. */
const config = readConfig(process.env);
describe.each(viaServer)('%s through the server (live)', (id) => {
  const source = createSource(id);
  it.skipIf(source.info.needs === 'key' && !config.adzuna)(
    'returns jobs the adapter can read',
    liveTest(async (ask) => {
      const url = source.urls({ terms: ['engineer'], places: [{ countryCode: 'DE', remote: false }] })[0] ?? '';
      const jobs = source.parse(await relayFor(url, config)?.(fetchJson(PATIENCE_MS, ask)));
      expect(jobs.length).toBeGreaterThan(0);
      expect(jobs.filter((j) => j.description.length > 50 && j.postedAt).length / jobs.length).toBeGreaterThan(0.8);
    }),
  );
});

describe.each([
  { platform: 'workday', company: 'workiva.wd503.careers' },
  { platform: 'smartrecruiters', company: 'BoschGroup' },
] as const)('company pages on $platform through the server (live)', (board) => {
  it(
    'returns jobs the adapter can read',
    liveTest(async (ask) => {
      const source = new CompanyBoardSource(board);
      const url = source.urls({ terms: ['engineer'] })[0] ?? '';
      const jobs = source.parse(await relayFor(url, config)?.(fetchJson(PATIENCE_MS, ask)));
      expect(jobs.length).toBeGreaterThan(0);
      for (const job of jobs) {
        expect(job.url).toMatch(/^https:/);
        expect(job.description.length).toBeGreaterThan(50);
      }
    }),
  );
});

const platforms = (Object.keys(COMPANY_PLATFORMS) as CompanyPlatform[]).filter((p) => !COMPANY_PLATFORMS[p].needs);
// Recruitee has no company in the suggestions; bunq has used it for years.
const exampleOf = (platform: CompanyPlatform) =>
  KNOWN_COMPANIES.find((c) => c.platform === platform) ?? { platform, company: 'bunq' };

describe.each(platforms)('company pages on %s (live)', (platform) => {
  const source = new CompanyBoardSource(exampleOf(platform));

  it(
    'answers browsers with jobs the adapter can read',
    liveTest((ask) => expectReadableCompanyPage(source, ask)),
  );
});
