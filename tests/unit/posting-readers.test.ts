/** The readers that turn a posting's text into facts, each with the wordings that postings really use. */
import { describe, expect, it } from 'vitest';
import { industriesOf } from '../../src/knowledge/industries';
import { relation, roleFamily } from '../../src/knowledge/role-families';
import { arrangementOf } from '../../src/match/arrangement';
import { employmentTypes } from '../../src/match/employment';
import { languageDemands, mentionsLeadership } from '../../src/match/job-features';
import { skillRequirements, type Necessity } from '../../src/match/requirements';
import { parseSalary } from '../../src/match/salary';
import { readStatements } from '../../src/match/statements';
import { hoursOutside, timeZoneDemand } from '../../src/match/time-zones';
import { aJob } from '../builders/job-builder';

const necessities = (text: string): Record<string, Necessity> =>
  Object.fromEntries(skillRequirements('', [], text).map((r) => [r.name, r.necessity]));

describe('skill requirements', () => {
  it.each([
    ['Required: Java and SQL', { Java: 'mandatory', SQL: 'mandatory' }],
    ['You must have Java, Selenium and SQL.', { Java: 'mandatory', Selenium: 'mandatory', SQL: 'mandatory' }],
    ['Java, Selenium and SQL are essential.', { Java: 'mandatory', Selenium: 'mandatory', SQL: 'mandatory' }],
    ['Java is required, Docker is a plus.', { Java: 'mandatory', Docker: 'preferred' }],
    ['Java is mandatory but Docker is optional.', { Java: 'mandatory', Docker: 'preferred' }],
    ['Preferred: Docker', { Docker: 'preferred' }],
    ['Experience with Docker is desirable.', { Docker: 'preferred' }],
    ['Docker is not mandatory.', { Docker: 'preferred' }],
    ['Docker is not required, but helpful.', { Docker: 'preferred' }],
    ['Docker is not required.', { Docker: 'unnecessary' }],
    ['No knowledge of Docker or Kubernetes is required.', { Docker: 'unnecessary', Kubernetes: 'unnecessary' }],
    ['You do not need Docker.', { Docker: 'unnecessary' }],
    ['We work with Java and Docker.', { Java: 'mentioned', Docker: 'mentioned' }],
    ['Python ist erforderlich, Docker ist von Vorteil.', { Python: 'mandatory', Docker: 'preferred' }],
  ] as const)('reads "%s"', (text, expected) => expect(necessities(text)).toEqual(expected));

  it('a heading governs the list under it, until the next heading', () => {
    const text =
      'Requirements:\n• Java\n• Selenium\nNice to have:\n• Docker\nWhat we offer\n• Work on our Python platform';
    expect(necessities(text)).toEqual({
      Java: 'mandatory',
      Selenium: 'mandatory',
      Docker: 'preferred',
      Python: 'mentioned',
    });
  });

  it('when a skill is named twice, the stronger statement counts, with its sentence', () => {
    const [java] = skillRequirements('', ['Java'], 'We use Java. Strong Java is required.');
    expect(java).toEqual({ name: 'Java', necessity: 'mandatory', evidence: 'Strong Java is required' });
  });
});

describe('visa, relocation and the right to work', () => {
  it.each([
    ['We offer visa sponsorship.', 'available'],
    ['We support you with your visa application and work permit.', 'available'],
    ['Unfortunately we cannot sponsor visas for this role.', 'unavailable'],
    ['Sponsorship is not available.', 'unavailable'],
    ['We love testing. Visa credit cards are accepted.', 'unknown'],
    ['Visa sponsorship is offered to seniors. No visa sponsorship for juniors.', 'conflicting'],
  ])('visa: "%s" is %s', (text, status) => expect(readStatements(text).visa.status).toBe(status));

  it('quotes the text it relies on, and says unknown when there is none', () => {
    expect(readStatements('Great job. A relocation package is included.').relocation).toEqual({
      status: 'available',
      evidence: ['A relocation package is included.'],
    });
    expect(readStatements('No relocation assistance.').relocation.status).toBe('unavailable');
    expect(readStatements('Great job.').relocation).toEqual({ status: 'unknown', evidence: [] });
  });

  it('reads where someone must already be allowed to work, and citizenship', () => {
    const right = readStatements('You must be authorized to work in the United States.').workRight;
    expect([...(right?.place.countries ?? [])]).toEqual(['US']);
    expect(right?.citizenship).toBe(false);
    expect(readStatements('US citizenship is required.').workRight?.citizenship).toBe(true);
    expect(readStatements('No right to work needed, we sort it out.').workRight).toBeUndefined();
  });
});

describe('work arrangement', () => {
  it('on-site statements beat a remote flag; a hybrid statement beats an on-site one', () => {
    expect(arrangementOf(aJob().describedAs('This is an on-site role.').build()).kind).toBe('onsite');
    expect(arrangementOf(aJob().onSiteIn('Berlin').describedAs('Hybrid work possible.').build()).kind).toBe('hybrid');
    expect(arrangementOf(aJob().titled('Tester, Remote').onSiteIn('Berlin').build()).conflict).toContain(
      'title says remote',
    );
    expect(arrangementOf(aJob().onSiteIn('Berlin').build())).toEqual({ kind: 'onsite' });
  });
});

describe('salary', () => {
  it.each([
    ['$60k - $80k', { min: 60_000, max: 80_000, currency: 'USD', period: 'year' }],
    ['60 - 80k EUR', { min: 60_000, max: 80_000, currency: 'EUR' }],
    ['USD 60,000–75,000/year', { min: 60_000, max: 75_000, currency: 'USD', yearlyMin: 60_000 }],
    ['60.000 € per year', { min: 60_000, max: 60_000, currency: 'EUR' }],
    ['20-25 USD per hour', { period: 'hour', yearlyMin: 41_600, yearlyMax: 52_000 }],
    ['3500 EUR per month', { period: 'month', yearlyMin: 42_000 }],
    ['£45,000', { currency: 'GBP', yearlyMax: 45_000 }],
    ['18-25 LPA INR', { min: 1_800_000, max: 2_500_000, currency: 'INR' }],
  ])('reads "%s"', (text, expected) => expect(parseSalary(text)).toMatchObject(expected));

  it('no amount means no salary', () => {
    expect(parseSalary('Competitive')).toBeUndefined();
    expect(parseSalary(undefined)).toBeUndefined();
    expect(parseSalary('50000')?.currency).toBeUndefined();
  });
});

describe('employment type, time zone, industry, leadership, languages', () => {
  it('employment types from the board, the title and clear statements', () => {
    expect(employmentTypes('full_time', 'Tester', '')).toEqual(['full-time']);
    expect(employmentTypes(undefined, 'Tester (freelance)', '')).toEqual(['contract']);
    expect(employmentTypes(undefined, 'Tester', 'This is a permanent position.')).toEqual(['permanent']);
    expect(employmentTypes(undefined, 'Tester', 'Contract testing with Pact.')).toEqual([]);
  });

  it('time zones only when the posting asks for them', () => {
    expect(timeZoneDemand('Working hours overlap with CET.')?.offset).toBe(1);
    expect(timeZoneDemand('Core hours: UTC -5')?.offset).toBe(-5);
    expect(timeZoneDemand('Our office is in EST land.')).toBeUndefined();
    expect([hoursOutside(-5, { from: 0, to: 3 }), hoursOutside(1, { from: 0, to: 3 })]).toEqual([5, 0]);
  });

  it('industries need more than one passing mention', () => {
    expect(industriesOf('A bank for banking people. We also sell insurance.')).toEqual(['Banking and finance']);
  });

  it('leadership', () => {
    expect(mentionsLeadership('You will lead a team of five.')).toBe(true);
    expect(mentionsLeadership('You work in a team of five.')).toBe(false);
  });

  it('languages: each part of a sentence speaks for itself; "not required" asks for nothing', () => {
    expect(languageDemands('Fluent English is required, German is a plus.')).toEqual([
      { name: 'English', required: true },
      { name: 'German', required: false },
    ]);
    expect(languageDemands('German is not required.')).toEqual([]);
    expect(languageDemands('German at B2 level required.')).toEqual([{ name: 'German', required: true, level: 'B2' }]);
  });
});

describe('role families', () => {
  it.each([
    ['QA Automation Engineer', 'software-testing'],
    ['SDET', 'software-testing'],
    ['Test Automation Architect', 'software-testing'],
    ['Industrial Automation Engineer', 'industrial-automation'],
    ['AI Workflow Automation Engineer', 'ai-automation'],
    ['RPA Engineer', 'process-automation'],
    ['Quality Control Engineer', 'product-quality'],
    ['Marketing Automation Manager', 'marketing'],
    ['Registered Nurse', 'nursing'],
    ['Backend Engineer', 'software-development'],
    ['Chief Happiness Person', undefined],
  ])('%s', (title, family) => expect(roleFamily(title)).toBe(family));

  it('relations', () => {
    expect(relation('software-testing', 'software-testing')).toBe('same');
    expect(relation('devops', 'software-testing')).toBe('related');
    expect(relation('software-testing', 'industrial-automation')).toBe('unrelated');
    expect(relation(undefined, 'nursing')).toBe('unknown');
  });
});
