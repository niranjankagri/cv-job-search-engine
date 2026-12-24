/** Job sources: how each site is reached, how reliable it was, closing dates and copies of one vacancy. */
import { describe, expect, it } from 'vitest';
import { cachedClient, MemoryStore, type AnswerInfo } from '../../src/jobs/cache';
import { closingDateIn } from '../../src/jobs/closing-date';
import { dedupe } from '../../src/jobs/dedupe';
import { HttpError, type HttpClient } from '../../src/jobs/http';
import { search } from '../../src/jobs/search-service';
import { ACCESS_LABEL, SITE_ACCESS } from '../../src/jobs/source-access';
import { createSources, SOURCE_INFO } from '../../src/jobs/source-factory';
import { describeHealth, nextHealth, stateOf, type HealthByName } from '../../src/jobs/source-health';
import { validJob } from '../../src/jobs/valid-job';
import { fixtureForUrl } from '../builders/fixtures';
import { aJob, TODAY } from '../builders/job-builder';

describe('how sites are reached', () => {
  it('names every site once, with a way and a reason', () => {
    const names = SITE_ACCESS.map((site) => site.name);
    expect(new Set(names).size).toBe(names.length);
    for (const { name } of SOURCE_INFO) expect(names).toContain(name);
    for (const { access, why } of SITE_ACCESS) {
      expect(access in ACCESS_LABEL).toBe(true);
      expect(why).not.toBe('');
    }
  });

  it.each([
    ['LinkedIn', 'link'],
    ['Indeed', 'link'],
    ['Remote Rocketship', 'link'],
    ['We Work Remotely', 'feed'],
    ['Jobgether', 'link'],
    ['Workday', 'server'],
    ['Greenhouse', 'browser'],
  ])('%s: %s', (name, access) => expect(SITE_ACCESS.find((s) => s.name === name)?.access).toBe(access));
});

describe('health of a source', () => {
  const run = (...runs: { count?: number; error?: string; stale?: string; cached?: boolean }[]): HealthByName =>
    runs.reduce<HealthByName>(
      (health, outcome, i) =>
        nextHealth(health, [{ source: 'jobicy', name: 'Jobicy', count: 0, ...outcome }], new Date(TODAY.getTime() + i)),
      {},
    );
  const state = (health: HealthByName) => stateOf(health.Jobicy!);

  it('one failure is not three, and an answer ends the count', () => {
    expect(state(run({ count: 5 }))).toBe('ok');
    expect(state(run({ count: 5 }, { error: 'x' }))).toBe('failing');
    expect(state(run({ error: 'x' }, { error: 'x' }, { stale: 'x' }))).toBe('down');
    expect(state(run({ error: 'x' }, { error: 'x' }, { error: 'x' }, { count: 1 }))).toBe('ok');
  });

  it('a board that answers without jobs is silent, not broken; kept answers do not count', () => {
    expect(state(run({ count: 0 }, { count: 0 }, { count: 0 }))).toBe('silent');
    expect(run({ count: 3, cached: true })).toEqual({});
  });

  it('says when it last answered', () => {
    const text = describeHealth(run({ count: 1 }, { error: 'x' }, { error: 'x' }, { error: 'x' }).Jobicy, (d) =>
      d.slice(0, 10),
    );
    expect(text).toBe('failed 3 times in a row, last answered 2026-12-22');
    expect(describeHealth(undefined, String)).toBeUndefined();
  });
});

describe('a board that fails after it had answered', () => {
  it('shows its last answer and says so; an answer that is too old is not used', async () => {
    let now = TODAY.getTime();
    let down = false;
    const http: HttpClient = async (url) => {
      if (down) throw new HttpError(url, 503);
      return fixtureForUrl(url);
    };
    const infos = new Map<string, AnswerInfo>();
    const client = cachedClient(
      http,
      new MemoryStore(),
      () => 1000,
      () => now,
      {
        onAnswer: (url, info) => infos.set(url, info),
        rescueMs: 60_000,
      },
    );
    const ask = () =>
      search(createSources(['remotive']), { terms: ['qa'] }, client, undefined, {
        now: () => TODAY,
        answerInfo: (url) => infos.get(url),
      });
    expect((await ask()).outcomes[0]).toMatchObject({ count: 3, cached: false });
    down = true;
    now += 30_000;
    const later = await ask();
    expect(later.jobs).toHaveLength(3);
    expect(later.outcomes[0]).toMatchObject({ count: 3, stale: 'HTTP 503 from remotive.com', cached: true });
    now += 60_000;
    expect((await ask()).outcomes[0]).toMatchObject({ count: 0, error: 'HTTP 503 from remotive.com' });
  });
});

describe('closing dates in the text', () => {
  it.each([
    ['Closing date: 30 November 2026', '2026-11-30'],
    ['Please apply by January 5th, 2027.', '2027-01-05'],
    ['Application deadline is 2027-02-01', '2027-02-01'],
    ['Applications close on Friday, 15 Jan 2027', '2027-01-15'],
    ['Apply before 03/04/2026', undefined],
    ['Closing date: 31 February 2027', undefined],
    ['We were founded on 30 November 2016', undefined],
  ])('"%s"', (text, date) => expect(closingDateIn(text)?.slice(0, 10)).toBe(date));

  it("does not replace the board's own date", () => {
    const job = {
      ...aJob().describedAs('Closing date: 30 November 2026').build(),
      expiresAt: '2027-01-01T00:00:00.000Z',
    };
    expect(validJob(job, TODAY)?.expiresAt).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('copies of one vacancy on two boards', () => {
  const full = aJob().titled('Senior QA Engineer').from('remotive', 'Acme').describedAs('Java tests. '.repeat(60));

  it('knows a title in another order, and keeps the copy with the text', () => {
    const thin = aJob()
      .titled('QA Engineer, Sr')
      .from('jobicy', 'Acme')
      .describedAs('Function: QA.')
      .postedOn('2026-12-21T00:00:00Z')
      .build();
    const [job, ...others] = dedupe([full.build(), thin]);
    expect(others).toEqual([]);
    expect(job).toMatchObject({ source: 'remotive', postedAt: '2026-12-21T00:00:00Z' });
    expect(job?.alternates).toEqual([{ source: 'jobicy', url: thin.url }]);
  });

  it('keeps different jobs apart', () => {
    const other = aJob().titled('QA Engineer').from('jobicy', 'Acme').build();
    expect(dedupe([full.build(), other])).toHaveLength(2);
  });
});
