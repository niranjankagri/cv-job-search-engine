/** Alternatives in a posting, and one answer to "is it met?" in every part of the app. */
import { describe, expect, it } from 'vitest';
import { parseProfile } from '../../src/cv/profile-parser';
import { skillGaps } from '../../src/insights/statistics';
import { prepareInterview } from '../../src/interview/preparation';
import { DEFAULT_LETTER_OPTIONS, writeLetter } from '../../src/letter/letter';
import { unitLabel } from '../../src/match/coverage';
import { readRequirements } from '../../src/match/requirements';
import { Scorer } from '../../src/match/scorer';
import { atsReport } from '../../src/resume/ats';
import { matchReport, readRequirement } from '../../src/resume/requirement';
import { originalResume } from '../../src/resume/tailor';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

const units = (text: string) =>
  readRequirements('', [], text).units.map(
    (u) => `${unitLabel(u)}${u.necessity === 'mentioned' ? '' : ` [${u.necessity}]`}`,
  );
const scorer = new Scorer(undefined, () => TODAY);

describe('requirements with alternatives', () => {
  it.each([
    ['You must know Java or Ruby.', ['Java or Ruby [mandatory]']],
    ['Java or Python is required.', ['Java or Python [mandatory]']],
    ['Selenium, Cypress or Playwright is a must.', ['Selenium, Cypress or Playwright [mandatory]']],
    ['Requires Jenkins or GitHub Actions.', ['Jenkins or GitHub Actions [mandatory]']],
    ['AWS, Azure or Google Cloud', ['AWS, Azure or Google Cloud']],
    ['Selenium and/or Playwright', ['Selenium or Playwright']],
    ['Either Java or Kotlin', ['Java or Kotlin']],
    ['One of Java, Python, Golang', ['Java, Python or Golang']],
    ['Any of the following: Java, Python, Golang', ['Java, Python or Golang']],
    ['At least one of the following languages: Java, Python and Ruby.', ['Java, Python or Ruby']],
    ['At least two of Java, Python and JavaScript are required.', ['2 of Java, Python, JavaScript [mandatory]']],
    ['Two or more of Java, Python, JavaScript', ['2 of Java, Python, JavaScript']],
    [
      'Java and either Selenium or Playwright are required.',
      ['Java [mandatory]', 'Selenium or Playwright [mandatory]'],
    ],
    ['Java or Python, Selenium and Docker', ['Java or Python', 'Selenium', 'Docker']],
    ['REST Assured or equivalent API testing framework', ['REST Assured or equivalent', 'API testing']],
    ['Java, Selenium or similar', ['Java or Selenium or equivalent']],
    ['CI/CD tools such as Jenkins, GitHub Actions', ['CI/CD', 'Jenkins or GitHub Actions or equivalent']],
    ['CI/CD tools (e.g. Jenkins, GitLab CI)', ['CI/CD', 'Jenkins or GitLab CI or equivalent']],
    ['Java, Ruby. Either language is sufficient.', ['Java or Ruby']],
    [
      'Java, Selenium and Playwright are required.',
      ['Java [mandatory]', 'Selenium [mandatory]', 'Playwright [mandatory]'],
    ],
    ['Experience with Kubernetes is a plus.', ['Kubernetes [preferred]']],
    ['Docker or Kubernetes would be a plus.', ['Docker or Kubernetes [preferred]']],
    ['No prior experience with Docker is required.', []],
    ['Java is a must. Java or Python is used in the team.', ['Java [mandatory]']],
  ])('"%s"', (text, expected) => expect(units(text)).toEqual(expected));

  it('a mention elsewhere does not turn an alternative into a requirement', () => {
    const { units: read } = readRequirements('Java Ruby Engineer', ['Ruby'], 'You must know Java or Ruby.');
    expect(read.map((u) => unitLabel(u))).toEqual(['Java or Ruby']);
  });
});

describe('meeting requirements with alternatives', () => {
  const score = (text: string, ...skills: string[]) =>
    scorer.scoreAll(
      [aJob().titled('QA Engineer').describedAs(text).build()],
      aProfile()
        .withTitles('QA Engineer')
        .withSkills(...skills)
        .build(),
    )[0]!;

  it('java, selenium and playwright cover "java or ruby" completely', () => {
    const text = 'You must know Java or Ruby. Either language is sufficient. Selenium and Playwright are required.';
    const result = score(text, 'Java', 'Selenium', 'Playwright');
    expect(result.mandatory).toEqual({ have: 3, total: 3 });
    expect(result.missingMandatory).toEqual([]);
    expect(result.missingSkills).toEqual([]);
    expect(result.reasons.map((r) => r.text).join()).not.toContain('Ruby');
  });

  it.each([
    ['at least two of Java, Python and JavaScript are required', ['Java'], 0],
    ['at least two of Java, Python and JavaScript are required', ['Java', 'Python'], 1],
    ['Jenkins or an equivalent is required', ['GitHub Actions'], 1],
    ['Jenkins is required', ['GitHub Actions'], 0],
    ['Java and either Selenium or Playwright are required', ['Java', 'Cypress'], 1],
    ['Java and either Selenium or Playwright are required', ['Java', 'Playwright'], 2],
  ])('%s, with %o: %i met', (text, skills, met) => expect(score(`${text}.`, ...skills).mandatory.have).toBe(met));

  it('a met alternative scores like a met single skill, an unmet one is named as a whole', () => {
    expect(score('Java or Ruby is required.', 'Java').score).toBe(score('Java is required.', 'Java').score);
    expect(score('Golang or Ruby is required.', 'Java').missingMandatory).toEqual(['Golang or Ruby']);
  });
});

describe('every part of the app reads requirements the same way', () => {
  const cv = [
    'Alex Morgan',
    'QA Engineer',
    'alex@example.com',
    'EXPERIENCE',
    'QA Engineer, Northwind',
    'Mar 2020 - Present',
    '- Built Selenium and Playwright tests in Java.',
    'SKILLS',
    'Java, Selenium, Playwright',
  ].join('\n');
  const text =
    'You must know Java or Ruby. Selenium and Playwright are required. AWS or Azure is required. Kubernetes is a plus.';
  const profile = parseProfile(cv, TODAY);
  const job = aJob().titled('QA Engineer').describedAs(text).build();
  const target = { title: job.title, company: job.company, text };
  const requirement = readRequirement(target, profile);
  const resume = originalResume(cv, profile);

  it('score, resume builder, ats check, skill gaps, interview and letter agree', () => {
    const [scored] = scorer.scoreAll([job], profile);
    expect(scored?.missingMandatory).toEqual(['AWS or Azure']);
    expect(scored?.mandatory).toEqual({ have: 3, total: 4 });

    const report = matchReport(requirement, resume);
    expect(report.missing.map((s) => s.name)).toEqual(['AWS', 'Azure', 'Kubernetes']);
    expect(report.requirements.filter((r) => r.unit.necessity === 'mandatory' && r.met)).toHaveLength(3);
    const ats = atsReport(resume, requirement, target, TODAY);
    expect(ats.missingMandatory).toEqual(['AWS or Azure']);
    expect(ats.categories.find((c) => c.id === 'mandatory')?.score).toBe(0.75);

    expect(skillGaps([scored!]).map((g) => g.label)).toEqual(expect.arrayContaining(['AWS', 'Azure', 'Kubernetes']));
    expect(skillGaps([scored!]).map((g) => g.label)).not.toContain('Ruby');

    const questions = prepareInterview(profile, target, cv, TODAY).groups.find((g) => g.id === 'missing')?.questions;
    expect(questions?.map((q) => q.text)).toEqual([
      'What is your experience with AWS or Azure?',
      'What is your experience with Kubernetes?',
    ]);
    const { hints } = writeLetter({ cvText: cv, profile, target, options: DEFAULT_LETTER_OPTIONS, today: TODAY });
    expect(hints.join()).toContain('AWS or Azure and Kubernetes');
    expect(hints.join()).not.toContain('Ruby');
  });
});
