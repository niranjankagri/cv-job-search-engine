import { describe, expect, it } from 'vitest';
import {
  activeFilters,
  DEFAULT_FILTERS,
  FILTER_RULES,
  hiddenCheck,
  sortResults,
  type FilterContext,
  type Filters,
} from '../../src/app/filters';
import { Scorer } from '../../src/match/scorer';
import type { Job } from '../../src/model/types';
import { anApplication, applicationsOf } from '../builders/application-builder';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

const profile = aProfile()
  .withTitles('QA Engineer')
  .withSkills('Selenium', 'Java')
  .livingIn('DE', 'Berlin')
  .speaking('English', 'C1')
  .build();
const scorer = new Scorer(undefined, () => TODAY);

/** Ids of the jobs that pass the filters. All scores, nothing else hidden. */
function shown(jobs: Job[], change: Partial<Filters>, more: Partial<FilterContext> = {}): string[] {
  const filters = { ...DEFAULT_FILTERS, minScore: 0, showBlocked: true, ...change };
  const check = hiddenCheck({ filters, saved: {}, applications: {}, dismissed: [], now: TODAY, ...more });
  return scorer
    .scoreAll(jobs, profile)
    .filter((r) => !check(r))
    .map((r) => r.job.title)
    .sort();
}
const job = (title: string, text = '') => aJob().titled(title).describedAs(text);

describe('filters', () => {
  it('title, company, city and country', () => {
    const jobs = [
      job('A tester').from('jobicy', 'Bright').onSiteIn('Berlin, Germany').build(),
      job('B tester').from('jobicy', 'Bright').onSiteIn('Paris, France').build(),
      job('C remote').from('jobicy', 'Other').remoteFor('Europe').build(),
      job('D remote').from('jobicy', 'Other').remoteFor('USA only').build(),
    ];
    expect(shown(jobs, { title: 'TESTER' })).toEqual(['A tester', 'B tester']);
    expect(shown(jobs, { company: 'other' })).toEqual(['C remote', 'D remote']);
    expect(shown(jobs, { city: 'paris' })).toEqual(['B tester']);
    // Remote jobs open to Germany belong to "Germany" as well.
    expect(shown(jobs, { country: 'DE' })).toEqual(['A tester', 'C remote']);
  });

  it('remote, hybrid and on-site can be combined', () => {
    const jobs = [
      job('R').build(),
      job('H', 'Hybrid: two days in the office.').onSiteIn('Berlin').build(),
      job('O').onSiteIn('Berlin').build(),
    ];
    expect(shown(jobs, { arrangements: ['hybrid', 'onsite'] })).toEqual(['H', 'O']);
    expect(shown(jobs, { remoteOnly: true })).toEqual(['R']);
  });

  it('salary: only the same currency is compared; jobs without one stay unless unwanted', () => {
    const paid = (title: string, salary?: string): Job => ({ ...job(title).build(), ...(salary ? { salary } : {}) });
    const jobs = [
      paid('low', '30,000-40,000 EUR per year'),
      paid('high', '70,000-90,000 EUR per year'),
      paid('dollars', '70,000-90,000 USD per year'),
      paid('silent'),
    ];
    expect(shown(jobs, { salaryMin: 60_000 })).toEqual(['dollars', 'high', 'silent']);
    expect(shown(jobs, { salaryMin: 60_000, keepWithoutSalary: false })).toEqual(['high']);
    expect(shown(jobs, { salaryMax: 50_000, keepWithoutSalary: false })).toEqual(['low']);
  });

  it('posting date: last days, a range, and jobs without a date', () => {
    const jobs = [
      job('today').postedOn('2026-12-22T08:00:00Z').build(),
      job('week').postedOn('2026-12-17T08:00:00Z').build(),
      job('old').postedOn('2026-11-01T08:00:00Z').build(),
      job('undated').postedOn(undefined).build(),
    ];
    expect(shown(jobs, { posted: '1' })).toEqual(['today', 'undated']);
    expect(shown(jobs, { posted: '7', keepWithoutDate: false })).toEqual(['today', 'week']);
    const range = {
      posted: 'custom',
      postedFrom: '2026-10-01',
      postedTo: '2026-12-17',
      keepWithoutDate: false,
    } as const;
    expect(shown(jobs, range)).toEqual(['old', 'week']);
  });

  it('experience, level, employment type', () => {
    const jobs = [
      job('Senior tester', 'At least 8 years of experience.').build(),
      job('Junior tester', '1 year of experience.').build(),
      { ...job('Tester').build(), jobType: 'contract' },
    ];
    expect(shown(jobs, { yearsMax: 3 })).toEqual(['Junior tester', 'Tester']);
    expect(shown(jobs, { yearsMin: 5 })).toEqual(['Senior tester', 'Tester']);
    expect(shown(jobs, { levels: ['senior'] })).toEqual(['Senior tester']);
    expect(shown(jobs, { employment: ['contract'] })).toEqual(['Tester']);
  });

  it('visa and relocation: only when the posting says so', () => {
    const jobs = [
      job('yes', 'We offer visa sponsorship and a relocation package.').build(),
      job('no', 'We do not offer visa sponsorship.').build(),
      job('silent').build(),
    ];
    expect(shown(jobs, { visa: true })).toEqual(['yes']);
    expect(shown(jobs, { relocation: true })).toEqual(['yes']);
  });

  it('skills, excluded words, language, source and its copies', () => {
    const jobs = [
      job('java', 'Java and Selenium. Fluent German required.').from('jobicy').build(),
      { ...job('python', 'Python, unpaid trial week').build(), alternates: [{ source: 'jobicy' as const, url: 'x' }] },
      job('other', 'Excel').build(),
    ];
    expect(shown(jobs, { skills: ['java', 'Selenium'] })).toEqual(['java']);
    expect(shown(jobs, { excludeWords: ['UNPAID'] })).toEqual(['java', 'other']);
    expect(shown(jobs, { language: 'German' })).toEqual(['java']);
    expect(shown(jobs, { sources: ['jobicy'] })).toEqual(['java', 'python']);
  });

  it('application status; applied, rejected and dismissed jobs can be hidden', () => {
    const [applied, rejected, dismissed, free] = ['applied', 'rejected', 'dismissed', 'free'].map((t) =>
      job(t).build(),
    );
    if (!applied || !rejected || !dismissed || !free) throw new Error('jobs');
    const jobs = [applied, rejected, dismissed, free];
    const applications = applicationsOf(
      anApplication(applied).movedTo('applied', '2026-12-01').build(),
      anApplication(rejected).movedTo('applied', '2026-12-01').movedTo('rejected', '2026-12-05').build(),
    );
    const context = { applications, dismissed: [dismissed.id], saved: { [free.id]: free } };
    expect(shown(jobs, {}, context)).toEqual(['applied', 'free']);
    expect(shown(jobs, { hideApplied: true }, context)).toEqual(['free']);
    expect(shown(jobs, { hideRejected: false, hideDismissed: false }, context)).toHaveLength(4);
    expect(shown(jobs, { status: 'applied' }, context)).toEqual(['applied']);
    expect(shown(jobs, { status: 'saved' }, context)).toEqual(['free']);
  });

  it('minimum and maximum score', () => {
    const jobs = [job('QA Engineer', 'Selenium and Java').build(), job('Chef', 'Cooking').build()];
    expect(shown(jobs, { minScore: 70 })).toEqual(['QA Engineer']);
    expect(shown(jobs, { maxScore: 30 })).toEqual(['Chef']);
  });
});

describe('active filters', () => {
  it('the defaults have no chip; every rule has one, and clearing it switches it off', () => {
    expect(activeFilters(DEFAULT_FILTERS)).toEqual([]);
    const all: Filters = {
      ...DEFAULT_FILTERS,
      maxScore: 80,
      dataset: 'strong',
      found: '7',
      remoteOnly: true,
      eligibleNow: true,
      showCheck: false,
      remoteFromHome: true,
      remoteWorldwide: true,
      moving: true,
      text: 'qa',
      title: 't',
      company: 'c',
      country: 'DE',
      city: 'Berlin',
      arrangements: ['remote'],
      salaryMin: 10,
      salaryMax: 20,
      yearsMin: 2,
      levels: ['senior'],
      employment: ['contract'],
      visa: true,
      relocation: true,
      language: 'German',
      industry: 'Finance',
      skills: ['Java'],
      excludeWords: ['unpaid'],
      sources: ['jobicy'],
      status: 'applied',
      posted: 'custom',
      postedFrom: '2026-12-01',
      hideApplied: true,
    };
    const chips = activeFilters(all);
    expect(chips.map((c) => c.id)).toEqual(Object.keys(FILTER_RULES));
    expect(chips.map((c) => c.text)).toEqual(
      expect.arrayContaining([
        'Germany',
        'Salary 10-20 EUR',
        'Asks for from 2 years',
        'Posted from 2026-12-01',
        'From Jobicy',
      ]),
    );
    const cleared = chips.reduce<Filters>((filters, chip) => ({ ...filters, ...chip.clear }), all);
    expect(activeFilters(cleared)).toEqual([]);
  });
});

describe('sorting', () => {
  const paid = (title: string, salary: string, text = ''): Job => ({ ...job(title, text).build(), salary });
  const results = scorer.scoreAll(
    [
      paid('A', '40,000 EUR per year', 'Java is required. Ruby is required.'),
      paid('B', '90,000 EUR per year', 'Java is required.'),
      job('C', 'Ruby is required.').onSiteIn('Paris, France').build(),
    ],
    profile,
  );
  const order = (sort: Filters['sort']) => sortResults(results, sort).map((r) => r.job.title);

  it('salary: highest first, none last; coverage: most required skills first; location: closest first', () => {
    expect(order('salary')).toEqual(['B', 'A', 'C']);
    expect(order('coverage')).toEqual(['B', 'A', 'C']);
    expect(order('place').at(-1)).toBe('C');
    expect(order('score')).toEqual(results.map((r) => r.job.title));
  });
});
