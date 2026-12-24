/** Jobs a person can take now, and those that only open after a move, a visa or an answer. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, hiddenCheck, type Filters } from '../../src/app/filters';
import { ELIGIBILITY_LABEL } from '../../src/match/eligibility';
import { describePlace } from '../../src/match/place';
import { Scorer } from '../../src/match/scorer';
import { readHiringLimit } from '../../src/match/statements';
import type { Job, Profile, WorkPreference } from '../../src/model/types';
import { aJob, TODAY } from '../builders/job-builder';
import { seniorTester } from '../builders/personas';

const score = (job: Job, profile: Profile) => new Scorer(undefined, () => TODAY).scoreAll([job], profile)[0]!;
const person = (more: Partial<WorkPreference> = {}) => seniorTester().preferring(more).build();
const remote = (location: string, text = '') =>
  aJob().titled('Senior QA Automation Engineer').describedAs(`Java and Selenium. ${text}`).remoteFor(location).build();
const berlin = (text = '') =>
  aJob()
    .titled('Senior QA Automation Engineer')
    .describedAs(`Java and Selenium. ${text}`)
    .onSiteIn('Berlin, Germany')
    .build();

describe('who a remote posting accepts, in its text', () => {
  it.each([
    ['You must be based in Germany.', 'Germany'],
    ['Candidates need to be located within the EU.', 'Europe'],
    ['We only hire in the United Kingdom.', 'United Kingdom'],
    ['This job is open to candidates in India.', 'India'],
    ['Applicants from Canada only.', 'Canada'],
    ['We are unable to hire anyone outside of the United States.', 'United States'],
    ['Work remotely from anywhere in Europe.', 'Europe'],
  ])('"%s" -> %s', (text, place) => {
    const limit = readHiringLimit(`Great team. ${text} Apply now.`);
    expect(describePlace(limit!.place)).toBe(place);
    expect(limit!.evidence).toBe(text);
  });

  it.each([
    'You do not need to be based in Germany.',
    'Our office is in Berlin.',
    'You must be available in US time zones.',
    'We test remotely in a friendly team.',
  ])('"%s" sets no limit', (text) => expect(readHiringLimit(text)).toBeUndefined());

  it('knows when a text opens the job to everyone', () => {
    expect(readHiringLimit('Work from anywhere in the world.')?.place.anywhere).toBe(true);
  });
});

describe('eligible now or later, for someone in India who needs a visa', () => {
  it.each([
    ['worldwide', remote('Worldwide'), {}, 'eligible', 'worldwide'],
    ['open to India', remote('India'), {}, 'eligible', 'home'],
    ['open to Asia', remote('APAC'), {}, 'eligible', 'home'],
    ['Europe only', remote('Europe'), {}, 'check', 'after-move'],
    ['Europe only, with a sponsor', remote('Europe', 'We offer visa sponsorship.'), {}, 'sponsorship', 'after-move'],
    ['Europe only, no sponsor', remote('Europe', 'No visa sponsorship.'), {}, 'ineligible', 'after-move'],
    ['Europe only, not moving', remote('Europe'), { relocate: false }, 'ineligible', 'region'],
    ['Germany, where they may work', remote('Germany'), { authorizedCountries: ['DE'] }, 'relocation', 'after-move'],
    ['Germany, no visa needed', berlin('No visa sponsorship mentioned.'), { needsVisa: false }, 'check', 'onsite'],
    ['United States', remote('USA only'), {}, 'ineligible', 'country'],
    ['no country named', remote('Remote'), {}, 'check', 'unstated'],
    ['in Berlin, sponsor unknown', berlin(), {}, 'check', 'onsite'],
    ['in Berlin, sponsored', berlin('Visa sponsorship is available.'), {}, 'sponsorship', 'onsite'],
  ] as const)('%s', (_name, job, preference, status, scope) => {
    expect(score(job, person(preference)).eligibility).toMatchObject({ status, scope });
  });

  it('a "worldwide" job whose text says Europe only is not open now, and quotes the text', () => {
    const { eligibility } = score(remote('Anywhere', 'You must be based in Europe.'), person({ relocate: false }));
    expect(eligibility.status).toBe('ineligible');
    expect(eligibility.issues[0]).toMatchObject({ topic: 'place', evidence: 'You must be based in Europe.' });
  });

  it('a board and a text that disagree have to be asked about', () => {
    const { eligibility } = score(remote('India', 'You must be based in Germany.'), person());
    expect(eligibility).toMatchObject({ status: 'check', issues: [{ topic: 'place' }] });
  });

  it('silence about the visa is never a promise, and a positive answer names what it rests on', () => {
    const unknown = score(berlin(), person()).eligibility;
    expect(unknown.issues.map((i) => i.text)).toEqual(['Does not say whether it sponsors a visa for Germany']);
    expect(score(remote('Worldwide'), person()).eligibility.basis).toEqual({
      text: 'Remote worldwide',
      evidence: 'Worldwide',
    });
    expect(ELIGIBILITY_LABEL[unknown.status]).toBe('Verification required');
  });

  it('without a country in the profile a limited job has to be checked', () => {
    const nowhere = seniorTester().livingIn(undefined).build();
    expect(score(remote('Germany'), nowhere).eligibility.issues[0]?.text).toContain('Set your country');
  });

  it('a job in a target country counts more when the visa is settled', () => {
    const points = (job: Job) => score(job, person()).breakdown.find((r) => r.rule === 'place')?.points;
    expect(points(berlin('Visa sponsorship is available.'))).toBeGreaterThan(points(berlin()) ?? 0);
  });
});

describe('eligibility filters', () => {
  const jobs = {
    worldwide: remote('Worldwide'),
    india: remote('India'),
    europe: remote('Europe'),
    sponsored: berlin('Visa sponsorship is available.'),
    us: remote('USA only'),
  };
  const shown = (change: Partial<Filters>) => {
    const filters = { ...DEFAULT_FILTERS, minScore: 0, ...change };
    const check = hiddenCheck({ filters, saved: {}, applications: {}, dismissed: [], now: TODAY });
    return Object.entries(jobs).flatMap(([name, job]) => (check(score(job, person())) ? [] : [name]));
  };

  it.each([
    [{}, ['worldwide', 'india', 'europe', 'sponsored']],
    [{ showBlocked: true }, ['worldwide', 'india', 'europe', 'sponsored', 'us']],
    [{ eligibleNow: true }, ['worldwide', 'india']],
    [{ remoteFromHome: true }, ['worldwide', 'india']],
    [{ remoteWorldwide: true }, ['worldwide']],
    [{ moving: true }, ['europe', 'sponsored']],
    [{ visa: true }, ['sponsored']],
    [{ showCheck: false }, ['worldwide', 'india', 'sponsored']],
  ] as const)('%o shows %o', (change, names) => expect(shown(change)).toEqual(names));
});
