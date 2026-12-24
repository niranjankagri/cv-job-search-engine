import { describe, expect, it } from 'vitest';
import {
  applicationTrend,
  byArrangement,
  byCountry,
  bySource,
  funnel,
  overview,
  scoreDistribution,
  seenWithin,
  skillDemand,
  skillGaps,
  startedWithin,
  top,
} from '../../src/insights/statistics';
import { Scorer } from '../../src/match/scorer';
import type { Job } from '../../src/model/types';
import { anApplication, applicationsOf } from '../builders/application-builder';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

const profile = aProfile().withTitles('QA Engineer').withSkills('Selenium', 'Java').livingIn('IN').build();
const score = (...jobs: Job[]) => new Scorer(undefined, () => TODAY).scoreAll(jobs, profile);
const qa = (text: string) => aJob().titled('QA Engineer').describedAs(text);

const jobs = [
  qa('Selenium and Java are required. Docker is a must.').build(),
  qa('Requirements: Selenium, Docker. Nice to have: Kubernetes.').from('jobicy').build(),
  qa('Java required.').remoteFor('USA only').build(),
  qa('Selenium').onSiteIn('Berlin, Germany').build(),
];

const applications = applicationsOf(
  anApplication().movedTo('applied', '2026-12-21').build(),
  anApplication().movedTo('applied', '2026-12-08').movedTo('interview-scheduled', '2026-12-12').build(),
  anApplication()
    .movedTo('applied', '2026-11-20')
    .movedTo('interview-completed', '2026-11-25')
    .movedTo('offer', '2026-12-01')
    .build(),
  anApplication()
    .movedTo('applied', '2026-12-08')
    .movedTo('assessment', '2026-12-09')
    .movedTo('rejected', '2026-12-10')
    .build(),
  anApplication().with({ followUpOn: '2026-12-30' }).build(),
);

describe('dashboard numbers', () => {
  it('match the jobs and applications they are counted from', () => {
    const results = score(...jobs);
    const saved = { [jobs[0]!.id]: jobs[0]! };
    const numbers = overview({ results, saved, applications, fresh: new Set([jobs[1]!.id]) });
    const withStatus = (status: string) => results.filter((r) => r.eligibility.status === status).length;
    expect(numbers).toEqual({
      discovered: 4,
      eligible: withStatus('eligible'),
      relocation: withStatus('relocation'),
      sponsorship: withStatus('sponsorship'),
      check: withStatus('check'),
      ineligible: withStatus('ineligible'),
      strong: results.filter((r) => !r.blocked && r.score >= 70).length,
      fresh: 1,
      saved: 1,
      sent: 4,
      interviews: 1,
      offers: 1,
      rejected: 1,
      followUps: 1,
    });
    const { eligible, relocation, sponsorship, check, ineligible } = numbers;
    expect(eligible + relocation + sponsorship + check + ineligible).toBe(numbers.discovered);
    expect(numbers.discovered - ineligible).toBe(2);
  });

  it('every job is in exactly one score group and one arrangement', () => {
    const results = score(...jobs);
    const sum = (counts: { count: number }[]) => counts.reduce((total, c) => total + c.count, 0);
    expect(scoreDistribution(results)).toHaveLength(10);
    expect(sum(scoreDistribution(results))).toBe(4);
    expect(byArrangement(results).map((c) => c.count)).toEqual([3, 0, 1]);
  });

  it('countries come from the postings; no country is said so', () => {
    expect(byCountry(score(...jobs))).toEqual(
      expect.arrayContaining([
        { label: 'Worldwide or not given', count: 2 },
        { label: 'United States', count: 1 },
        { label: 'Germany', count: 1 },
      ]),
    );
  });

  it('boards: jobs, average score and how many fit', () => {
    const results = score(...jobs);
    const remotive = bySource(results).find((s) => s.label === 'Remotive');
    const own = results.filter((r) => r.job.source === 'remotive');
    expect(remotive).toMatchObject({
      count: 3,
      averageScore: Math.round(own.reduce((s, r) => s + r.score, 0) / 3),
    });
  });

  it('small groups are joined as "Other"', () => {
    const counts = [5, 4, 2, 1].map((count, i) => ({ label: `c${i}`, count }));
    expect(top(counts, 3)).toEqual([counts[0], counts[1], { label: 'Other', count: 3 }]);
    expect(top(counts, 4)).toEqual(counts);
  });
});

describe('skills', () => {
  it('counts what jobs ask for and knows what the person has', () => {
    const demand = skillDemand(score(...jobs));
    expect(demand.find((d) => d.label === 'Selenium')).toMatchObject({ count: 3, have: true });
    expect(demand.find((d) => d.label === 'Docker')).toMatchObject({ count: 2, mandatory: 2, have: false });
  });

  it('gaps: required skills first, only from jobs the person can take', () => {
    const gaps = skillGaps(score(...jobs, qa('Terraform is required').remoteFor('USA only').build()));
    expect(gaps.map((g) => g.label)).toEqual(['Docker', 'Kubernetes']);
    expect(gaps[0]).toMatchObject({ priority: 'high', share: 1 });
    expect(skillGaps([])).toEqual([]);
  });
});

describe('applications over time', () => {
  it('the funnel counts how far each one got, also those rejected later', () => {
    expect(funnel(applications).map((s) => s.count)).toEqual([4, 3, 2, 1, 0]);
  });

  it('weeks start on Monday and include empty ones', () => {
    const trend = applicationTrend(applications, TODAY, 5);
    expect(trend).toEqual([
      { label: '23 Nov', count: 0 },
      { label: '30 Nov', count: 0 },
      { label: '7 Dec', count: 2 },
      { label: '14 Dec', count: 0 },
      { label: '21 Dec', count: 1 },
    ]);
  });

  it('ranges limit jobs by when they were first seen and applications by when they were sent', () => {
    const results = score(...jobs);
    const seen = { [jobs[0]!.id]: '2026-10-01T00:00:00Z', [jobs[1]!.id]: '2026-12-20T00:00:00Z' };
    expect(seenWithin(results, seen, '7', TODAY)).toHaveLength(3);
    expect(seenWithin(results, seen, 'all', TODAY)).toHaveLength(4);
    expect(Object.keys(startedWithin(applications, '30', TODAY))).toHaveLength(3);
  });
});
