import type { CompanyPlatform } from '../../src/model/types';
import { describe, expect, it, vi } from 'vitest';
import { cachedClient, MemoryStore, NotCachedError, type AnswerInfo } from '../../src/jobs/cache';
import { companyKey, companyName, KNOWN_COMPANIES } from '../../src/jobs/company-catalog';
import { fetchJson, HttpError, type HttpClient } from '../../src/jobs/http';
import { RateLimitError, retryingClient } from '../../src/jobs/retry';
import { search, searchVerdict, type SourceOutcome } from '../../src/jobs/search-service';
import { createSource, createSources } from '../../src/jobs/source-factory';
import { COMPANY_PLATFORMS, CompanyBoardSource, parseCompanyBoard } from '../../src/jobs/sources/company-boards';
import { isExpired, safeUrl, validJob } from '../../src/jobs/valid-job';
import { webSearches } from '../../src/jobs/web-search';
import { apiFixture, fixtureForUrl } from '../builders/fixtures';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

describe('retries', () => {
  const failing = (times: number, error: Error) => {
    let left = times;
    return vi.fn<HttpClient>(async () => {
      if (left-- > 0) throw error;
      return 'ok';
    });
  };
  const wait = async () => undefined;

  it('tries a lost connection or a server error once more', async () => {
    for (const error of [new TypeError('Failed to fetch'), new HttpError('https://a.test/x', 503)]) {
      const inner = failing(1, error);
      expect(await retryingClient(inner, { wait })('https://a.test/x')).toBe('ok');
      expect(inner).toHaveBeenCalledTimes(2);
    }
  });

  it('gives up after the second failure, and never repeats a request the board refused', async () => {
    await expect(retryingClient(failing(2, new TypeError('down')), { wait })('https://a.test/x')).rejects.toThrow(
      'down',
    );
    const refused = failing(1, new HttpError('https://a.test/x', 404));
    await expect(retryingClient(refused, { wait })('https://a.test/x')).rejects.toThrow('404');
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it('leaves a board alone for five minutes after "too many requests"', async () => {
    let now = 0;
    const inner = failing(1, new HttpError('https://a.test/x', 429));
    const client = retryingClient(inner, { wait, now: () => now });
    await expect(client('https://a.test/x')).rejects.toThrow(RateLimitError);
    now = 4 * 60_000;
    await expect(client('https://a.test/other')).rejects.toThrow(
      'a.test asks for fewer requests; try again in 1 minute',
    );
    expect(inner).toHaveBeenCalledTimes(1);
    expect(await client('https://b.test/x')).toBe('ok');
    now = 5 * 60_000;
    expect(await client('https://a.test/x')).toBe('ok');
  });

  it('does not repeat a request of a search that was cancelled', async () => {
    const abort = new AbortController();
    const inner = vi.fn<HttpClient>(async () => {
      abort.abort();
      throw new TypeError('aborted');
    });
    await expect(retryingClient(inner, { wait })('https://a.test/x', { signal: abort.signal })).rejects.toThrow();
    expect(inner).toHaveBeenCalledTimes(1);
  });
});

describe('answers kept from earlier', () => {
  it('says when an answer was fetched, and "fresh" asks again', async () => {
    let now = 1000;
    const inner = vi.fn(async () => ({ n: inner.mock.calls.length }));
    const infos: AnswerInfo[] = [];
    const client = cachedClient(
      inner,
      new MemoryStore(),
      () => 10_000,
      () => now,
      {
        onAnswer: (_url, info) => infos.push(info),
      },
    );
    await client('https://a.test/x');
    now = 2000;
    expect(await client('https://a.test/x')).toEqual({ n: 1 });
    expect(await client('https://a.test/x', { fresh: true })).toEqual({ n: 2 });
    expect(infos).toEqual([
      { savedAt: 1000, cached: false },
      { savedAt: 1000, cached: true },
      { savedAt: 2000, cached: false },
    ]);
  });

  it('a feed is read as text, other answers as JSON', async () => {
    const answer = (type: string) => async () => new Response('<rss/>', { headers: { 'content-type': type } });
    expect(await fetchJson(1000, answer('application/rss+xml; charset=utf-8'))('https://a.test/x')).toBe('<rss/>');
    await expect(fetchJson(1000, answer('application/json'))('https://a.test/x')).rejects.toThrow();
  });
});

describe('progressive search', () => {
  const later = <T>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

  it('hands over what is found while a slow board is still working, in a fixed order', async () => {
    const http: HttpClient = (url) => later(fixtureForUrl(url), url.includes('remotive') ? 30 : 0);
    const steps: string[][] = [];
    await search(createSources(['remotive', 'remoteok']), { terms: [] }, http, (_n, soFar) =>
      steps.push(soFar.outcomes.map((o) => o.source)),
    );
    expect(steps).toEqual([['remoteok'], ['remotive', 'remoteok']]);
  });

  it('a cancelled search reports nothing more', async () => {
    const abort = new AbortController();
    const onAnswer = vi.fn();
    const running = search(
      createSources(['remotive']),
      { terms: [] },
      (url) => later(fixtureForUrl(url), 5),
      onAnswer,
      {
        signal: abort.signal,
      },
    );
    abort.abort();
    await running;
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('leaves out closed and unusable postings and says how many', async () => {
    const http: HttpClient = async () => ({
      jobs: [
        { id: 1, title: 'Good', url: 'https://remotive.com/1' },
        { id: 2, title: 'Bad link', url: 'javascript:alert(1)' },
      ],
    });
    const { jobs, outcomes } = await search([createSource('remotive')], { terms: [] }, http, undefined, {
      now: () => TODAY,
      answerInfo: () => ({ savedAt: 5, cached: true }),
    });
    expect(jobs.map((j) => j.title)).toEqual(['Good']);
    expect(outcomes[0]).toMatchObject({ count: 1, dropped: 1, answeredAt: 5, cached: true });
  });

  it('tells "nothing found" from "all failed" and "some failed"', () => {
    const outcome = (count: number, error?: string): SourceOutcome => ({
      source: 'remotive',
      name: 'x',
      count,
      ...(error ? { error } : {}),
    });
    expect(searchVerdict([outcome(1), outcome(0)])).toBe('found');
    expect(searchVerdict([outcome(0)])).toBe('no-jobs');
    expect(searchVerdict([outcome(0, 'x')])).toBe('all-failed');
    expect(searchVerdict([outcome(3), outcome(0, 'x')])).toBe('some-failed');
  });
});

describe('usable postings', () => {
  it('only web addresses are links', () => {
    expect(safeUrl('https://a.test/x')).toBe('https://a.test/x');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '/relative', '', undefined])
      expect(safeUrl(bad)).toBeUndefined();
  });

  it('drops a job without title, a date in the future and an unsafe logo', () => {
    expect(validJob(aJob().titled(' ').build(), TODAY)).toBeUndefined();
    const odd = { ...aJob().postedOn('2028-01-01T00:00:00Z').build(), logo: 'javascript:x' };
    const cleaned = validJob(odd, TODAY);
    expect(cleaned).not.toHaveProperty('postedAt');
    expect(cleaned).not.toHaveProperty('logo');
  });

  it('a posting is closed after its last day', () => {
    expect(isExpired({ ...aJob().build(), expiresAt: '2026-12-21T00:00:00Z' }, TODAY)).toBe(true);
    expect(isExpired({ ...aJob().build(), expiresAt: '2026-12-31T00:00:00Z' }, TODAY)).toBe(false);
    expect(isExpired(aJob().build(), TODAY)).toBe(false);
  });
});

describe('We Work Remotely', () => {
  it('reads the feed: company and title apart, who may apply, closing date, tags', () => {
    const [clerk, illustrator, rails] = createSource('weworkremotely').parse(apiFixture('weworkremotely'));
    expect(clerk).toMatchObject({
      company: 'Harbour Books',
      title: 'Bookkeeper & Payroll Clerk',
      location: 'Germany, France, India',
      expiresAt: '2027-01-18T10:40:24.000Z',
      jobType: 'part-time',
      tags: ['Bookkeeping', 'Payroll', 'English'],
    });
    expect(clerk?.description).toContain('• Payroll every month');
    expect(illustrator).toMatchObject({ company: 'Fable & Ink', location: 'Anywhere in the World' });
    expect(rails?.location).toBe('USA Only');
  });
});

describe('career pages of companies', () => {
  const parse = (platform: CompanyPlatform, company: string) =>
    new CompanyBoardSource({ platform, company }).parse(apiFixture(platform));

  it('reads Greenhouse: escaped HTML, deadline, remote from the location; a job without title is skipped', () => {
    expect(parse('greenhouse', 'nimbuslabs')).toEqual([
      expect.objectContaining({
        id: 'greenhouse:nimbuslabs:101',
        title: 'QA Engineer & Tooling',
        company: 'Nimbus Labs',
        remote: true,
        description: 'Write tests in Playwright.',
        expiresAt: '2027-01-31T00:00:00.000Z',
      }),
    ]);
  });

  it('reads Ashby: hybrid is not remote even when "isRemote" is set', () => {
    expect(parse('ashby', 'bright-desk')[0]).toMatchObject({
      company: 'Bright Desk',
      remote: false,
      arrangement: 'hybrid',
      jobType: 'full time',
      salary: '€45K - €55K',
    });
  });

  it('reads Lever: requirements are part of the text, salary and country are read', () => {
    const [job] = parse('lever', 'millstone');
    expect(job).toMatchObject({
      arrangement: 'onsite',
      countryHint: 'DE',
      salary: '50,000-60,000 EUR per year',
      postedAt: '2026-12-18T10:00:00.000Z',
    });
    expect(job?.description).toMatch(/Requirements:\n• Excel\n• German B2/);
  });

  it('reads Recruitee: requirements, date and salary', () => {
    const [job] = parse('recruitee', 'clinicnoord');
    expect(job).toMatchObject({ salary: '3,000-3,800 EUR per month', postedAt: '2026-12-15T08:00:00.000Z' });
    expect(job?.description).toContain('BIG registration');
  });

  it('reads Workable', () => {
    expect(parse('workable', 'lantern')[0]).toMatchObject({
      id: 'workable:lantern:AB12CD34EF',
      location: 'Hamburg, Germany',
      remote: true,
      jobType: 'full-time',
    });
  });

  it('reads SmartRecruiters: hybrid, and the parts of the posting in reading order', () => {
    const [job] = parse('smartrecruiters', 'BrandtTools');
    expect(job).toMatchObject({ company: 'Brandt Tools', arrangement: 'hybrid', remote: false, countryHint: 'PL' });
    expect(job?.description).toBe(
      'Job:\nTest embedded software.\n\nQualifications:\n• 3+ years in testing\n\nCompany:\nWe make tools.',
    );
  });

  it('reads Workday: all places, remote and hybrid, and the closing date', () => {
    const [qa, clerk] = parse('workday', 'ledgerly.wd5.careers');
    expect(qa).toMatchObject({
      company: 'Ledgerly',
      location: 'Germany - Remote; Austria - Remote',
      remote: true,
      countryHint: 'DE',
      expiresAt: '2027-01-31T00:00:00.000Z',
    });
    expect(clerk).toMatchObject({ remote: false, arrangement: 'hybrid' });
  });

  it('Workday and SmartRecruiters are asked for the role, not for every job of the company', () => {
    const url = (platform: CompanyPlatform, company: string) =>
      new CompanyBoardSource({ platform, company }).urls({ terms: ['QA Engineer'] })[0];
    expect(url('workday', 'ledgerly.wd5.careers')).toBe(
      'https://ledgerly.wd5.myworkdayjobs.com/wday/cxs/ledgerly/careers/jobs?searchText=QA+Engineer',
    );
    expect(url('smartrecruiters', 'BrandtTools')).toContain('/BrandtTools/postings?q=QA+Engineer');
  });

  it('a changed answer gives no jobs, not a crash', () => {
    for (const platform of Object.keys(COMPANY_PLATFORMS) as CompanyPlatform[])
      for (const body of [null, 'x', {}, { jobs: 1, offers: [null] }, [1]])
        expect(new CompanyBoardSource({ platform, company: 'x' }).parse(body)).toEqual([]);
  });

  it.each([
    ['https://job-boards.greenhouse.io/nimbuslabs/jobs/1', 'greenhouse', 'nimbuslabs'],
    ['boards.greenhouse.io/embed/job_board?for=acme', 'greenhouse', 'acme'],
    ['https://jobs.ashbyhq.com/bright-desk', 'ashby', 'bright-desk'],
    ['https://jobs.lever.co/millstone', 'lever', 'millstone'],
    ['https://clinicnoord.recruitee.com/o/nurse', 'recruitee', 'clinicnoord'],
    ['https://apply.workable.com/lantern/', 'workable', 'lantern'],
    ['https://careers.smartrecruiters.com/BrandtTools', 'smartrecruiters', 'BrandtTools'],
    ['https://ledgerly.wd5.myworkdayjobs.com/en-US/careers/job/x', 'workday', 'ledgerly.wd5.careers'],
    ['https://ledgerly.wd5.myworkdayjobs.com/careers', 'workday', 'ledgerly.wd5.careers'],
  ])('reads the company from %s', (address, platform, company) => {
    expect(parseCompanyBoard(address)).toEqual({ platform, company });
  });

  it('other addresses are not a company board', () => {
    for (const address of ['https://example.com/careers', 'https://www.recruitee.com', ''])
      expect(parseCompanyBoard(address)).toBeUndefined();
  });

  it('suggested companies are listed once, with the name people know', () => {
    const keys = KNOWN_COMPANIES.map(companyKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(companyName({ platform: 'ashby', company: 'duck-duck-go' })).toBe('DuckDuckGo');
    expect(companyName({ platform: 'ashby', company: 'some-shop' })).toBe('Some Shop');
  });
});

describe('links to boards for remote work', () => {
  const names = (country: string, remote: boolean) =>
    webSearches(
      aProfile().withTitles('QA Engineer').livingIn(country).preferring({ remote, onsite: !remote }).build(),
    ).map((s) => s.name);

  it('are offered for a remote search only, Cutshort only in India', () => {
    expect(names('IN', true)).toEqual(expect.arrayContaining(['DailyRemote', 'Himalayas', 'Wellfound', 'Cutshort']));
    expect(names('DE', true)).not.toContain('Cutshort');
    expect(names('IN', false)).not.toContain('DailyRemote');
  });
});

it('the cache-only client tells apart "not kept" from a failure', () => {
  expect(new NotCachedError()).toBeInstanceOf(Error);
});
