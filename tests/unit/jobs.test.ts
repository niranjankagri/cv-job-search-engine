import { describe, expect, it, vi } from 'vitest';
import { cachedClient, clearCache, MemoryStore } from '../../src/jobs/cache';
import { decodeEntities, htmlToText } from '../../src/jobs/html';
import { fetchJson, HttpError, type HttpClient } from '../../src/jobs/http';
import { buildQuery, rolePhrase, shortPhrase } from '../../src/jobs/query-builder';
import { dedupe, search } from '../../src/jobs/search-service';
import { createSource, createSources, SOURCE_IDS, sourceInfo } from '../../src/jobs/source-factory';
import { salaryText } from '../../src/jobs/sources/source';
import type { SourceId } from '../../src/model/types';
import { apiFixture } from '../builders/fixtures';
import { aJob } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

const fixtureFor = (url: string): unknown => {
  const host = new URL(url).host;
  const name = (['remotive', 'jobicy', 'remoteok', 'arbeitnow'] as const).find((n) => host.includes(n));
  if (!name) throw new Error(`No fixture for ${url}`);
  return apiFixture(name);
};

describe('html', () => {
  it('keeps paragraphs and list items as lines and drops tags', () => {
    expect(htmlToText('<p>One</p><ul><li>Two</li><li>Three &amp; four</li></ul><br>Five')).toBe(
      'One\n\n• Two\n• Three & four\n\nFive',
    );
  });

  it('handles HTML that was escaped twice (Arbeitnow)', () => {
    expect(htmlToText('&lt;p&gt;F&amp;uuml;r dich&lt;/p&gt;')).toBe('Für dich');
  });

  it('removes scripts and styles with their content', () => {
    expect(htmlToText('<style>p{}</style><script>alert(1)</script><p>Text</p>')).toBe('Text');
  });

  it('decodes numeric entities and leaves unknown ones alone', () => {
    expect(decodeEntities('&#8364; &#x41; &bogus; &#0;')).toBe('€ A &bogus; &#0;');
  });
});

describe('job board adapters', () => {
  it.each(SOURCE_IDS)('%s turns its recorded response into jobs', (id) => {
    const source = createSource(id);
    const jobs = source.parse(fixtureFor(source.urls({ terms: ['qa'] })[0] ?? ''));
    expect(jobs.length).toBe(3);
    for (const job of jobs) {
      expect(job.id.startsWith(`${id}:`)).toBe(true);
      expect(job.title).not.toBe('');
      expect(job.url).toMatch(/^https:\/\//);
      expect(job.description).not.toMatch(/<[a-z]/i);
      expect(job.postedAt).toMatch(/^2026-12-\d\dT/);
    }
  });

  it.each(SOURCE_IDS)('%s returns no jobs (and does not throw) for a changed or broken response', (id) => {
    const source = createSource(id);
    for (const body of [null, 'text', 42, {}, [], { jobs: 'x', data: [1, null] }, [{ legal: 'only' }]]) {
      expect(source.parse(body)).toEqual([]);
    }
  });

  it('Remotive: dates without a time zone are UTC; one request whatever the terms', () => {
    const source = createSource('remotive');
    expect(source.urls({ terms: ['a', 'b', 'c'] })).toEqual(['https://remotive.com/api/remote-jobs']);
    const [job] = source.parse(apiFixture('remotive'));
    expect(job?.postedAt).toBe('2026-12-20T09:00:00.000Z');
    expect(job?.tags).toContain('QA');
  });

  it('Jobicy: one request per search term (max 3), salary text, decoded industry, level as tag', () => {
    const source = createSource('jobicy');
    expect(source.urls({ terms: ['QA Engineer', 'Java', 'SQL', 'more'] })).toEqual([
      'https://jobicy.com/api/jobs?count=50&tag=QA%20Engineer',
      'https://jobicy.com/api/jobs?count=50&tag=Java',
      'https://jobicy.com/api/jobs?count=50&tag=SQL',
    ]);
    const [job] = source.parse(apiFixture('jobicy'));
    expect(job?.salary).toBe('1,800,000-2,600,000 INR per year');
    expect(job?.tags).toEqual(['Software Development & QA', 'Senior']);
    expect(job?.location).toBe('India');
  });

  it('Remote OK: skips the legal notice, salary only when given', () => {
    const jobs = createSource('remoteok').parse(apiFixture('remoteok'));
    expect(jobs.map((j) => j.title)).toEqual([
      'Test Automation Engineer (Cypress)',
      'Data Engineer',
      'Sales Development Representative',
    ]);
    expect(jobs[0]?.salary).toBe('90,000-120,000 USD per year');
    expect(jobs[1]?.salary).toBeUndefined();
  });

  it('Arbeitnow: on-site flag, Germany hint, two pages', () => {
    const source = createSource('arbeitnow');
    expect(source.urls({ terms: [] })).toHaveLength(2);
    const [first] = source.parse(apiFixture('arbeitnow'));
    expect(first).toMatchObject({ remote: false, location: 'Berlin', countryHint: 'DE' });
    expect(first?.description).toContain('Wir suchen einen Digital Marketing Manager für unser Team');
  });

  it('salary text from parts', () => {
    expect(salaryText(50000, 70000, 'EUR', 'yearly')).toBe('50,000-70,000 EUR per year');
    expect(salaryText(30, undefined, 'USD', 'hourly')).toBe('30 USD per hour');
    expect(salaryText(0, 0)).toBeUndefined();
  });

  it('the factory knows every board and refuses an unknown one', () => {
    expect(createSources().map((s) => s.info.id)).toEqual(SOURCE_IDS);
    expect(() => sourceInfo('monster' as SourceId)).toThrow('Unknown job source');
  });
});

describe('search', () => {
  it('asks every board, merges their jobs and reports each board', async () => {
    const http: HttpClient = async (url) => fixtureFor(url);
    const result = await search(createSources(), { terms: ['QA Engineer'] }, http);
    expect(result.jobs).toHaveLength(12);
    expect(result.outcomes.map((o) => [o.source, o.count])).toEqual([
      ['remotive', 3],
      ['jobicy', 3],
      ['remoteok', 3],
      ['arbeitnow', 6],
    ]);
  });

  it('keeps the other boards when one fails', async () => {
    const http: HttpClient = async (url) => {
      if (url.includes('remoteok')) throw new HttpError(url, 503);
      return fixtureFor(url);
    };
    const result = await search(createSources(['remoteok', 'remotive']), { terms: [] }, http);
    expect(result.jobs).toHaveLength(3);
    expect(result.outcomes[0]).toMatchObject({ source: 'remoteok', count: 0, error: 'HTTP 503 from remoteok.com' });
  });

  it('shows a job that several boards carry once, the newest copy', () => {
    const old = aJob().titled('Data Engineer').from('remoteok', 'Quarry Data').postedOn('2026-12-01T00:00:00Z').build();
    const fresh = aJob().titled('Data  engineer!').from('jobicy', 'Quarry-Data').postedOn('2026-12-20T00:00:00Z').build();
    expect(dedupe([old, fresh])).toEqual([fresh]);
  });
});

describe('cache', () => {
  it('reuses a response within its time and fetches again after it', async () => {
    let now = 0;
    const inner = vi.fn(async () => ({ n: inner.mock.calls.length }));
    const client = cachedClient(inner, new MemoryStore(), () => 1000, () => now);
    await client('https://a.test/x');
    now = 999;
    expect(await client('https://a.test/x')).toEqual({ n: 1 });
    now = 1000;
    expect(await client('https://a.test/x')).toEqual({ n: 2 });
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('survives a corrupt entry and a full storage', async () => {
    const store = new MemoryStore();
    store.setItem('cvjse:cache:https://a.test/x', '{not json');
    store.setItem('cvjse:cache:https://a.test/old', '{}');
    store.setItem('cvjse:v1:profile', '{}');
    const full = Object.assign(Object.create(store) as MemoryStore, {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    const client = cachedClient(async () => 'fresh', full, () => 1000);
    expect(await client('https://a.test/x')).toBe('fresh');
    // The full store was cleared of cached responses, the profile was kept.
    expect(store.getItem('cvjse:cache:https://a.test/old')).toBeNull();
    expect(store.getItem('cvjse:v1:profile')).toBe('{}');
  });

  it('clearCache removes only cached responses', () => {
    const store = new MemoryStore();
    store.setItem('cvjse:cache:x', '1');
    store.setItem('other', '2');
    clearCache(store);
    expect([store.getItem('cvjse:cache:x'), store.getItem('other')]).toEqual([null, '2']);
  });
});

describe('fetchJson', () => {
  it('returns the JSON body and sends no credentials', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    expect(await fetchJson(1000, fetchImpl)('https://a.test/x')).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith('https://a.test/x', expect.objectContaining({ credentials: 'omit' }));
  });

  it('throws HttpError for a failed status', async () => {
    const fetchImpl = async () => new Response('busy', { status: 429 });
    await expect(fetchJson(1000, fetchImpl)('https://a.test/x')).rejects.toThrow('HTTP 429 from a.test');
  });
});

describe('query builder', () => {
  it('turns titles into short and full role phrases, then adds core skills', () => {
    const profile = aProfile()
      .withTitles('Senior QA Automation Engineer', 'Software Tester')
      .withSkills('Communication', 'Selenium', 'Java')
      .build();
    expect(buildQuery(profile).terms).toEqual(['QA Engineer', 'Software Tester', 'QA Automation Engineer', 'Selenium']);
  });

  it('falls back to the headline when there are no titles or skills', () => {
    expect(buildQuery({ ...aProfile().withTitles().build(), headline: 'Lead Beekeeper' }).terms).toEqual(['Beekeeper']);
  });

  it('phrase helpers', () => {
    expect(rolePhrase('Senior Data Analyst (m/w/d)')).toBe('Data Analyst');
    expect(shortPhrase('Digital Marketing Manager')).toBe('Digital Manager');
    expect(shortPhrase('Nurse')).toBeUndefined();
  });
});
