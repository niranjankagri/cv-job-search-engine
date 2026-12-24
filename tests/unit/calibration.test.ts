/** The score as a whole, on postings sorted by hand, and the indicators next to it. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, readSettings } from '../../src/app/settings';
import { readDuties } from '../../src/match/duties';
import { DEFAULT_LIMITS } from '../../src/match/limits';
import { DEFAULT_WEIGHTS, Scorer } from '../../src/match/scorer';
import type { Job, Profile } from '../../src/model/types';
import { calibrationJobs, type Group } from '../builders/calibration';
import { aJob, TODAY } from '../builders/job-builder';
import { seniorTester } from '../builders/personas';
import { aProfile } from '../builders/profile-builder';

const scorer = new Scorer(undefined, () => TODAY);
const score = (job: Job, profile: Profile = seniorTester().build()) => scorer.scoreAll([job], profile)[0]!;

describe('calibration on postings sorted by hand', () => {
  const cases = calibrationJobs();
  const results = scorer.scoreAll(
    cases.map((c) => c.job),
    seniorTester().build(),
  );
  const of = (group: Group) =>
    results.filter((r) => cases.find((c) => c.job.id === r.job.id)?.group === group).map((r) => r.score);

  it('jobs to apply for are strong matches, unclear ones good, the rest is not', () => {
    expect(Math.min(...of('apply'))).toBeGreaterThanOrEqual(80);
    expect(Math.min(...of('worth a look'))).toBeGreaterThanOrEqual(50);
    expect(Math.max(...of('poor'))).toBeLessThan(50);
    expect(Math.max(...of('wrong'))).toBeLessThanOrEqual(DEFAULT_LIMITS.unrelated);
  });

  it('the groups do not overlap', () => {
    const [apply, look, poor, wrong] = [of('apply'), of('worth a look'), of('poor'), of('wrong')];
    expect(Math.min(...look)).toBeGreaterThan(Math.max(...poor));
    expect(Math.min(...poor)).toBeGreaterThanOrEqual(Math.max(...wrong));
    const mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / all.length;
    expect(mean(apply)).toBeGreaterThan(mean(look));
  });
});

describe('the first ten jobs', () => {
  it('are in the profession, at the level, and reachable, even in a long list of tempting wrong ones', () => {
    const copies = Array.from({ length: 12 }, (_, i) =>
      calibrationJobs().map((c) => ({ ...c, job: { ...c.job, id: `${c.job.id}-${i}` } })),
    ).flat();
    const results = scorer.scoreAll(
      copies.map((c) => c.job),
      seniorTester().build(),
    );
    const groups = results.slice(0, 10).map((r) => copies.find((c) => c.job.id === r.job.id)?.group);
    expect(groups.filter((g) => g === 'poor' || g === 'wrong')).toEqual([]);
    for (const { eligibility, indicators, features } of results.slice(0, 10)) {
      expect(eligibility.status).not.toBe('ineligible');
      expect(['fits', 'close']).toContain(indicators.experience);
      expect(features.family).toBe('software-testing');
    }
  });
});

describe('required skills', () => {
  const job = (text: string) => aJob().titled('QA Engineer').describedAs(text).build();
  const person = (...skills: string[]) =>
    aProfile()
      .withTitles('QA Engineer')
      .withSkills(...skills)
      .build();

  it('weigh more than skills a posting only names', () => {
    const missingRequired = score(
      job('Java is required. We also use Docker and Selenium.'),
      person('Docker', 'Selenium'),
    );
    const missingNamed = score(job('Java is required. We also use Docker and Selenium.'), person('Java', 'Selenium'));
    expect(missingNamed.score).toBeGreaterThan(missingRequired.score);
  });

  it.each([
    [['Java', 'Selenium', 'SQL', 'Docker'], 100],
    [['Java', 'Selenium', 'SQL'], 100],
    [['Java', 'Selenium'], DEFAULT_LIMITS.missingRequired],
    [['Java'], DEFAULT_LIMITS.missingRequired - 20],
  ])('%o of java, selenium, sql and docker: at most %i', (skills, limit) => {
    const result = score(job('Java, Selenium, SQL and Docker are required.'), person(...skills));
    expect(result.score).toBeLessThanOrEqual(limit);
    if (limit < 100) expect(result.reasons.map((r) => r.text).join()).toContain('required skills are missing');
  });
});

describe('responsibilities', () => {
  const text = [
    'What you will do:',
    '- Write Selenium tests.',
    '- Test our REST APIs with Postman.',
    '- Enjoy lunch with the team.',
    'Requirements:',
    '- Kubernetes.',
  ].join('\n');

  it('are read from their own part of the posting', () => {
    expect(readDuties(text)).toEqual([
      'Write Selenium tests.',
      'Test our REST APIs with Postman.',
      'Enjoy lunch with the team.',
    ]);
    expect(readDuties('We are a team of ten. You will like it.')).toEqual([]);
  });

  it('count when they can be compared, and are left out when not', () => {
    const duties = (description: string) =>
      score(aJob().describedAs(description).build(), aProfile().withSkills('Selenium').build()).breakdown.find(
        (r) => r.rule === 'duties',
      );
    expect(duties(text)).toMatchObject({
      points: 5,
      reasons: [{ text: 'You have worked with what 1 of its 2 technical responsibilities are about' }],
    });
    expect(duties('Selenium')).toMatchObject({ notRated: true });
  });
});

describe('indicators', () => {
  it('a full posting is trusted, a posting of one line is not and is never a strong match', () => {
    const [first] = calibrationJobs();
    expect(score(first!.job).indicators).toMatchObject({
      experience: 'fits',
      confidence: { level: 'high', missing: [] },
    });
    const thin = score(aJob().titled('Senior QA Automation Engineer').describedAs('Join us! Java.').build());
    expect(thin.indicators.confidence).toMatchObject({ level: 'low' });
    expect(thin.indicators.confidence.missing).toContain('a full description');
    expect(thin.score).toBeLessThanOrEqual(DEFAULT_LIMITS.thinPosting);
  });

  it.each([
    ['Junior QA Engineer', '', 'below'],
    ['QA Engineer', '0-2 years of experience.', 'below'],
    ['Senior QA Engineer', '8+ years of experience.', 'fits'],
    ['QA Lead', '', 'close'],
    ['QA Engineer', '15+ years of experience.', 'above'],
    ['QA Engineer', '', 'unstated'],
  ])('%s, "%s" is %s', (title, text, fit) =>
    expect(score(aJob().titled(title).describedAs(text).build()).indicators.experience).toBe(fit),
  );

  it('the professional match ignores place and age', () => {
    const near = aJob().titled('QA Engineer').describedAs('Java, Selenium').postedOn('2026-12-21T00:00:00Z').build();
    const far = { ...near, id: 'far', location: 'USA only', postedAt: '2026-01-01T00:00:00Z' };
    expect(score(far).indicators.professional).toBe(score(near).indicators.professional);
    expect(score(far).score).toBeLessThan(score(near).score);
  });
});

describe('stored weights', () => {
  it('the untouched defaults of earlier versions give way to the new ones; chosen weights stay', () => {
    const earlier = { skills: 45, title: 25, level: 10, place: 10, age: 5, background: 5, salary: 5 };
    expect(readSettings({ weights: earlier }).weights).toEqual(DEFAULT_WEIGHTS);
    expect(readSettings({ weights: { ...earlier, title: 60 } }).weights).toEqual({
      ...DEFAULT_SETTINGS.weights,
      ...earlier,
      title: 60,
    });
  });
});
