/** Years and level: what a posting asks for, at least and at most, and who it is meant for. */
import { describe, expect, it } from 'vitest';
import { readSettings } from '../../src/app/settings';
import { describeYears, levelOfText, readExperience } from '../../src/match/experience';
import { DEFAULT_LIMITS } from '../../src/match/limits';
import { Scorer } from '../../src/match/scorer';
import type { Job, Profile } from '../../src/model/types';
import { aJob, TODAY } from '../builders/job-builder';
import { graduateTester, seniorTester } from '../builders/personas';

const score = (job: Job, profile: Profile, limits = DEFAULT_LIMITS as Record<keyof typeof DEFAULT_LIMITS, number>) =>
  new Scorer(
    undefined,
    () => TODAY,
    undefined,
    () => limits,
  ).scoreAll([job], profile)[0]!;
const STACK = 'Java, Selenium, Playwright, REST Assured, TestNG and Jenkins are required.';

describe('reading the experience a posting asks for', () => {
  it.each([
    ['0-1 year of experience', 0, 1],
    ['0–2 years of professional experience', 0, 2],
    ['3 to 5 years of experience in QA', 3, 5],
    ['Up to 2 years of work experience', undefined, 2],
    ['Less than 3 years experience', undefined, 3],
    ['At least 5 years of experience', 5, undefined],
    ['8+ years in a similar role', 8, undefined],
    ['Experience: 1.5+ years', 1.5, undefined],
    ['Requirements\n0-1 year', 0, 1],
    ['5+ years of experience in testing. 2+ years of experience with Playwright.', 5, undefined],
  ])('reads "%s"', (text, min, max) => {
    const demand = readExperience('Tester', text);
    expect([demand?.min, demand?.max]).toEqual([min, max]);
  });

  it.each([
    'Founded 25 years ago.',
    'We have 20 years of experience in banking.',
    'With over 15 years of experience, our company builds bridges.',
    '8+ years of experience preferred.',
    'The project runs for 2 years.',
  ])('takes no limit from "%s"', (text) => expect(readExperience('Tester', text)).toBeUndefined());

  it.each([
    ['QA Engineer', 'We welcome recent graduates.', 'entry'],
    ['QA Engineer', 'An entry-level position in our test team.', 'entry'],
    ['QA Engineer', 'Start your career with us!', 'entry'],
    ['QA Engineer', 'We are looking for junior engineers.', 'entry'],
    ['QA Engineer', 'No prior experience required.', 'entry'],
    ['Graduate Test Engineer', '', 'entry'],
    ['QA Intern', '', 'intern'],
    ['QA Engineer', 'This paid internship is in Pune.', 'intern'],
  ])('%s: "%s" is meant for %s', (title, text, audience) =>
    expect(readExperience(title, text)?.audience).toBe(audience),
  );

  it.each([
    ['QA Engineer', 'You will mentor junior engineers and recent graduates.'],
    ['QA Engineer', 'No prior experience with Docker is required.'],
    ['QA Engineer', 'A graduate degree in computer science.'],
    ['Senior QA Engineer', 'Recent graduates can apply for our other jobs.'],
    ['QA Engineer', '5+ years of experience. Early-career people find other jobs on our page.'],
  ])('%s: "%s" is not a beginner\u2019s job', (title, text) =>
    expect(readExperience(title, text)?.audience).toBeUndefined(),
  );

  it('notes equivalent experience, quotes the posting and describes the years', () => {
    const demand = readExperience('Tester', 'Nice team. 7+ years of experience or equivalent. Great food.');
    expect(demand).toMatchObject({ equivalent: true, evidence: '7+ years of experience or equivalent.' });
    expect([{ min: 0, max: 1 }, { min: 5 }, { max: 2 }, {}].map(describeYears)).toEqual([
      '0-1 years',
      '5+ years',
      'up to 2 years',
      '',
    ]);
  });

  it('reads a level from the text when the title has none', () => {
    expect(levelOfText('We are looking for a Senior Test Engineer.')).toBe('senior');
    expect(levelOfText('You work with senior engineers and report to a lead developer.')).toBeUndefined();
  });
});

describe('experience in the score', () => {
  const graduateJob = () =>
    aJob()
      .titled('QA Automation Engineer')
      .describedAs(`For recent graduates and junior engineers. 0–1 year of experience. ${STACK}`)
      .build();

  it('a graduate job is no match for a senior, with the reason; it is a strong one for a graduate', () => {
    const senior = score(graduateJob(), seniorTester().build());
    expect(senior.score).toBeLessThanOrEqual(DEFAULT_LIMITS.careerStart);
    expect(senior.reasons[0]).toEqual({
      kind: 'warning',
      text: 'Meant for the start of a career (0-1 years), you have 10.5 years',
    });
    expect(score(graduateJob(), graduateTester().build()).score).toBeGreaterThan(senior.score);
  });

  it('a senior who asks for lower levels gets it without the limit', () => {
    const open = seniorTester().preferring({ lowerLevels: true }).build();
    expect(score(graduateJob(), open).score).toBeGreaterThanOrEqual(70);
    const chosen = seniorTester()
      .preferring({ levels: ['junior', 'senior'] })
      .build();
    expect(score(graduateJob(), chosen).score).toBeGreaterThanOrEqual(70);
  });

  it.each([
    ['QA Automation Engineer', '3-5 years of experience.', 'you may be overqualified'],
    ['Mid-level QA Automation Engineer', '1-2 years of experience.', 'Meant for the start of a career'],
    ['Junior QA Automation Engineer', '', 'Meant for the start of a career'],
    ['QA Automation Intern', '', 'An internship'],
  ])('%s, "%s" is never a strong match for ten years', (title, years, reason) => {
    const result = score(aJob().titled(title).describedAs(`${years} ${STACK}`).build(), seniorTester().build());
    expect(result.verdict).not.toBe('strong');
    expect(result.reasons.map((r) => r.text).join()).toContain(reason);
  });

  it.each([
    ['Senior QA Automation Engineer', '8+ years of experience.'],
    ['QA Automation Engineer', '5+ years of experience.'],
    ['QA Automation Engineer', '8-10 years of experience.'],
    ['Lead QA Automation Engineer', '10+ years of experience.'],
  ])('%s, "%s" stays a strong match for ten years', (title, years) => {
    const job = aJob().titled(title).describedAs(`${years} ${STACK}`).build();
    expect(score(job, seniorTester().build()).verdict).toBe('strong');
  });

  it('a beginner is told about jobs far above, unless equivalent experience counts', () => {
    const job = (text: string) => aJob().titled('QA Engineer').describedAs(`${text} Java, Selenium, SQL.`).build();
    const strict = score(job('7+ years of experience.'), graduateTester().build());
    expect(strict.score).toBeLessThanOrEqual(DEFAULT_LIMITS.underqualified);
    const soft = score(job('7+ years of experience or equivalent.'), graduateTester().build());
    expect(soft.reasons.map((r) => r.text)).toContain('It also accepts equivalent experience');
    expect(soft.score).toBeGreaterThan(strict.score);
  });

  it('levels the person did not choose are limited', () => {
    const profile = seniorTester()
      .preferring({ levels: ['lead'] })
      .build();
    const job = (title: string) => aJob().titled(title).describedAs(STACK).build();
    expect(score(job('Senior QA Automation Engineer'), profile).verdict).not.toBe('strong');
    expect(score(job('Lead QA Automation Engineer'), profile).verdict).toBe('strong');
  });

  it('limits can be changed, 100 switches one off, and odd stored values fall back', () => {
    expect(score(graduateJob(), seniorTester().build(), { ...DEFAULT_LIMITS, careerStart: 10 }).score).toBe(10);
    expect(score(graduateJob(), seniorTester().build(), { ...DEFAULT_LIMITS, careerStart: 100 }).score).toBeGreaterThan(
      DEFAULT_LIMITS.careerStart,
    );
    const { limits } = readSettings({ limits: { careerStart: 20, unrelated: 'x', overqualified: 400 } });
    expect(limits).toEqual({ ...DEFAULT_LIMITS, careerStart: 20 });
  });
});
