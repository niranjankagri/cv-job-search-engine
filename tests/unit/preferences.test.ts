/** Learned preferences: from real choices, with a reason, limited, and never stronger than eligibility. */
import { describe, expect, it } from 'vitest';
import { Scorer } from '../../src/match/scorer';
import type { Job } from '../../src/model/types';
import { factsOf, isFeedback, type Feedback, type FeedbackKind } from '../../src/recommend/feedback';
import { learn, personalise, STRENGTHS, type Choices } from '../../src/recommend/preferences';
import { anApplication, applicationsOf } from '../builders/application-builder';
import { aJob, TODAY } from '../builders/job-builder';
import { seniorTester } from '../builders/personas';

const profile = seniorTester().build();
const said = (kind: FeedbackKind, ...jobs: Job[]): Record<string, Feedback> =>
  Object.fromEntries(jobs.map((job) => [job.id, { kind, at: TODAY.toISOString(), facts: factsOf(job) }]));
const from = (choices: Partial<Choices>) =>
  learn({ feedback: {}, saved: {}, applications: {}, dismissed: [], followedCompanies: [], profile, ...choices });
const ids = (choices: Partial<Choices>) => from(choices).map((s) => `${s.id} ${Math.sign(s.weight)}`);
const text = 'Java and Selenium are required. Five years of experience.';
const qa = (company = 'Acme') =>
  aJob().titled('Senior QA Automation Engineer').from('jobicy', company).describedAs(text);
const rank = (jobs: Job[], choices: Partial<Choices>, max: number = STRENGTHS.normal) =>
  personalise(new Scorer(undefined, () => TODAY).scoreAll(jobs, profile), from(choices), max);

describe('what is learned', () => {
  it('nothing from one silent choice, something from several', () => {
    const [a, b] = [qa('One').build(), qa('Two').build()];
    expect(from({ saved: { [a.id]: a } })).toEqual([]);
    expect(ids({ saved: { [a.id]: a, [b.id]: b } })).toEqual(['role:automation engineer test 1']);
  });

  it.each<[FeedbackKind, Job, string[]]>([
    ['company', qa('Bad Ltd').build(), ['company:badltd -1']],
    ['wrong-location', qa().onSiteIn('Berlin, Germany').build(), ['place:DE -1']],
    ['wrong-seniority', aJob().titled('Junior QA Engineer').build(), ['level:junior -1']],
    ['no-sponsorship', qa().onSiteIn('Berlin, Germany').build(), ['sponsorship:none -1']],
    ['irrelevant-role', aJob().titled('Hardware Technician').build(), ['role:hardware technician -1']],
    ['salary-low', { ...qa().build(), salary: '20,000 - 30,000 EUR per year' }, ['salary:EUR -1']],
    ['salary-low', qa().build(), []],
    ['already-applied', qa().build(), []],
  ])('feedback "%s"', (kind, job, expected) => expect(ids({ feedback: said(kind, job) })).toEqual(expected));

  it("never speaks against the person's own profession", () => {
    const own = aJob().titled('QA Engineer').build();
    expect(ids({ feedback: said('irrelevant-role', own) })).toEqual([]);
    expect(ids({ dismissed: [1, 2, 3, 4].map(() => aJob().titled('QA Engineer').build()) })).toEqual([]);
    expect(ids({ dismissed: [1, 2, 3].map(() => aJob().titled('Truck Driver').build()) })).toEqual([
      'role:driver truck -1',
    ]);
  });

  it('applications and followed companies count, each with its reason', () => {
    const job = qa('Acme').build();
    const signals = from({
      applications: applicationsOf(anApplication(job).movedTo('applied', '2026-12-01').build()),
      followedCompanies: ['Acme GmbH'],
    });
    expect(signals.map((s) => s.because)).toEqual(['you follow this company', 'you applied to 1']);
  });
});

describe('what it does to the order', () => {
  it('moves jobs, keeps every score and every job, and says why', () => {
    const [plain, liked] = [qa('Plain').build(), qa('Liked').build()];
    const before = rank([plain, liked], {});
    const after = rank([plain, liked], { followedCompanies: ['Liked'] });
    expect(before[0]!.job).toBe(plain);
    expect(after[0]!.job).toBe(liked);
    expect(after.map((r) => r.score).sort()).toEqual(before.map((r) => r.score).sort());
    expect(after[0]!.preference).toEqual({ points: 3, reasons: ['Jobs at Liked: you follow this company'] });
    expect(after[1]!.preference).toBeUndefined();
  });

  it('never moves up a job that is ruled out or must be verified', () => {
    const ruledOut = qa('Liked').remoteFor('USA only').build();
    const unclear = { ...qa('Liked').onSiteIn('Berlin, Germany').build() };
    const open = qa('Plain').build();
    const after = rank([ruledOut, unclear, open], { followedCompanies: ['Liked'] }, STRENGTHS.strong);
    expect(after.map((r) => r.job)).toHaveLength(3);
    expect(after[0]!.job).toBe(open);
    expect(after.at(-1)!.job).toBe(ruledOut);
    for (const result of after.filter((r) => r.blocked || r.eligibility.status === 'check'))
      expect(result.preference?.points ?? 0).toBeLessThanOrEqual(0);
  });

  it.each(Object.entries(STRENGTHS))('strength %s: at most %i points', (_name, max) => {
    const job = qa('Bad').onSiteIn('Berlin, Germany').build();
    const feedback = {
      ...said('company', qa('Bad').build()),
      ...said('wrong-location', qa().onSiteIn('Munich, Germany').build()),
      ...said('no-sponsorship', qa().onSiteIn('Bonn, Germany').build()),
      ...said('wrong-seniority', qa().build(), qa().build()),
    };
    expect(rank([job], { feedback }, max)[0]!.preference?.points).toBe(-max);
  });
});

it('damaged feedback is not read', () => {
  const good = Object.values(said('company', qa().build()))[0]!;
  expect(isFeedback(good)).toBe(true);
  for (const bad of [
    null,
    'x',
    { ...good, kind: 'nonsense' },
    { ...good, facts: null },
    { ...good, facts: { title: 1 } },
  ])
    expect(isFeedback(bad)).toBe(false);
});
