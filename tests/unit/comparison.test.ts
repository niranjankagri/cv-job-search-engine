import { describe, expect, it } from 'vitest';
import { Controller } from '../../src/app/controller';
import { AppStorage } from '../../src/app/storage';
import { compareJobs, MAX_COMPARED, NOT_GIVEN } from '../../src/insights/comparison';
import { MemoryStore } from '../../src/jobs/cache';
import { benefitsOf } from '../../src/match/benefits';
import { Scorer } from '../../src/match/scorer';
import { fixtureForUrl, sampleCv } from '../builders/fixtures';
import { aJob, TODAY } from '../builders/job-builder';
import { seniorTester } from '../builders/personas';

const results = new Scorer(undefined, () => TODAY).scoreAll(
  [
    aJob()
      .titled('Senior QA Engineer')
      .describedAs(
        'Java and Selenium are required. 8+ years of experience. Visa sponsorship is available. Health insurance.',
      )
      .onSiteIn('Berlin, Germany')
      .postedOn('2026-12-20T08:00:00Z')
      .build(),
    aJob()
      .titled('QA Lead')
      .describedAs('Java, Golang and Ruby are required. Fluent German is required.')
      .remoteFor('Worldwide')
      .postedOn('2026-12-01T08:00:00Z')
      .build(),
  ],
  seniorTester().build(),
);
const rows = compareJobs(results);
const row = (label: string) => rows.find((r) => r.label === label)!;
const berlin = results.findIndex((r) => r.job.title === 'Senior QA Engineer');

describe('jobs side by side', () => {
  it('answers every question for every job, in the order of the jobs', () => {
    expect(rows.every((r) => r.values.length === 2)).toBe(true);
    expect(rows.map((r) => r.label)).toEqual(
      expect.arrayContaining([
        'Overall match',
        'Required skills',
        'Missing skills',
        'Eligibility',
        'Experience asked for',
        'Level',
        'Salary',
        'Contract',
        'Location',
        'Where you must live',
        'Visa sponsorship',
        'Relocation help',
        'Languages',
        'Posted',
        'Benefits',
        'Responsibilities',
      ]),
    );
    expect(row('Required skills').values[berlin]).toBe('2 of 2');
    expect(row('Missing skills').values[1 - berlin]).toBe('Golang, Ruby');
    expect(row('Visa sponsorship').values[berlin]).toBe('Offered: "Visa sponsorship is available."');
    expect(row('Languages').values[1 - berlin]).toBe('German');
  });

  it('marks real differences, not silence', () => {
    expect(row('Eligibility').differs).toBe(true);
    expect(row('Salary')).toMatchObject({ values: [NOT_GIVEN, NOT_GIVEN], differs: false });
    expect(row('Benefits')).toMatchObject({ differs: false });
    expect(row('Benefits').values[berlin]).toBe('Health insurance');
  });

  it('names a best job only where one is clearly ahead', () => {
    expect(row('Required skills').best).toBe(berlin);
    expect(row('Posted').best).toBe(berlin);
    expect(row('Location').best).toBeUndefined();
    expect(compareJobs([results[0]!, results[0]!]).every((r) => r.best === undefined && !r.differs)).toBe(true);
  });

  it('benefits are read in fixed words', () => {
    expect(benefitsOf('Flexible working hours, a learning budget, stock options and a gym membership.')).toEqual([
      'Flexible hours',
      'Learning budget',
      'Shares or options',
      'Fitness',
    ]);
    expect(benefitsOf('We share knowledge.')).toEqual([]);
  });
});

describe('choosing jobs to compare', () => {
  it('takes up to four, says so for a fifth, and forgets jobs that are gone', async () => {
    const controller = new Controller({
      storage: new AppStorage(new MemoryStore()),
      http: async (url) => fixtureForUrl(url),
      now: () => TODAY,
      loadSample: async (name) => sampleCv(name as 'nurse'),
    });
    await controller.readSample('software-tester');
    await controller.findJobs();
    const state = () => controller.store.get();
    const ids = state().results.map((r) => r.job.id);
    for (const id of ids.slice(0, MAX_COMPARED + 1)) controller.search.setCompared(id, true);
    expect(state().compared).toEqual(ids.slice(0, MAX_COMPARED));
    expect(state().status).toMatchObject({ kind: 'error' });
    controller.search.setCompared(ids[0]!, false);
    expect(state().compared).toHaveLength(3);
    controller.store.update({ jobs: state().jobs.filter((job) => job.id !== ids[1]) });
    controller.search.rescore();
    expect(state().compared).toEqual(ids.slice(2, 4));
    controller.search.clearCompared();
    expect(state().compared).toEqual([]);
  });
});
