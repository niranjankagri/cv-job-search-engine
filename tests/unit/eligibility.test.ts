/** Eligibility is judged apart from the score, and never turns silence into a yes. */
import { describe, expect, it } from 'vitest';
import type { EligibilityTopic } from '../../src/match/eligibility';
import { Scorer } from '../../src/match/scorer';
import type { Job, Profile, WorkPreference } from '../../src/model/types';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

const scorer = new Scorer(undefined, () => TODAY);
const judge = (job: Job, profile: Profile) => scorer.scoreAll([job], profile)[0]!.eligibility;
const issue = (job: Job, profile: Profile, topic: EligibilityTopic) =>
  judge(job, profile).issues.find((i) => i.topic === topic);

/** An example, not a default: a tester in India who would move to Germany, the Netherlands, Denmark or Sweden. */
const mover = (more: Partial<WorkPreference> = {}) =>
  aProfile()
    .withTitles('SDET', 'QA Lead')
    .withSkills('Java', 'Selenium')
    .livingIn('IN')
    .preferring({
      onsite: false,
      relocate: true,
      targetCountries: ['DE', 'NL', 'DK', 'SE'],
      needsVisa: true,
      englishOnly: true,
      ...more,
    })
    .build();
const inBerlin = (text = '') =>
  aJob().titled('SDET').describedAs(`Java and Selenium. ${text}`).onSiteIn('Berlin').build();

describe('moving abroad', () => {
  it('visa: offered, refused, contradictory or not mentioned', () => {
    expect(judge(inBerlin('We offer visa sponsorship.'), mover())).toEqual({
      status: 'sponsorship',
      issues: [],
      moves: true,
      abroad: true,
      scope: 'onsite',
      basis: { text: 'Offers visa sponsorship for Germany', evidence: 'We offer visa sponsorship.' },
    });
    expect(issue(inBerlin('We do not offer visa sponsorship.'), mover(), 'visa')).toMatchObject({
      kind: 'blocks',
      evidence: 'We do not offer visa sponsorship.',
    });
    expect(issue(inBerlin(), mover(), 'visa')).toEqual({
      topic: 'visa',
      kind: 'check',
      text: 'Does not say whether it sponsors a visa for Germany',
    });
    expect(issue(inBerlin('Visa support for some. No visa support for juniors.'), mover(), 'visa')?.text).toContain(
      'Contradictory',
    );
  });

  it('a strong match that is closed stays a strong match, with the restriction shown', () => {
    const [result] = scorer.scoreAll([inBerlin('We do not offer visa sponsorship.')], mover());
    expect(result).toMatchObject({ verdict: 'strong', blocked: true, eligibility: { status: 'ineligible' } });
    expect(result?.reasons[0]).toEqual({ kind: 'warning', text: 'No visa sponsorship for Germany' });
  });

  it('no visa question where the person may already work', () => {
    expect(judge(inBerlin(), mover({ authorizedCountries: ['DE'] }))).toMatchObject({
      status: 'relocation',
      moves: true,
      abroad: false,
    });
  });

  it('relocation help is only asked about when wanted', () => {
    const text = 'Visa sponsorship available.';
    expect(issue(inBerlin(text), mover(), 'relocation')).toBeUndefined();
    expect(issue(inBerlin(text), mover({ wantsRelocationHelp: true }), 'relocation')?.kind).toBe('check');
    expect(
      issue(inBerlin(`${text} Relocation package included.`), mover({ wantsRelocationHelp: true }), 'relocation'),
    ).toBeUndefined();
  });

  it('a language the person lacks has to be asked about; when only English is wanted the job is out', () => {
    expect(issue(inBerlin('Fluent German is required.'), mover(), 'language')?.kind).toBe('blocks');
    expect(issue(inBerlin('Fluent German is required.'), mover({ englishOnly: false }), 'language')).toMatchObject({
      kind: 'check',
      text: 'Asks for German, not at B2+ in your profile',
    });
  });

  it('remote within a target country needs the move first, elsewhere it is closed', () => {
    const remote = (place: string) => judge(aJob().titled('SDET').remoteFor(place).build(), mover()).status;
    expect([remote('Germany'), remote('United States'), remote('India'), remote('Worldwide')]).toEqual([
      'check',
      'ineligible',
      'eligible',
      'eligible',
    ]);
  });
});

describe('the right to work', () => {
  const remote = (text: string) => aJob().titled('SDET').describedAs(text).remoteFor('Worldwide').build();

  it('blocks when the posting asks for a right the profile does not show', () => {
    expect(
      issue(remote('You must be authorized to work in the US.'), aProfile().livingIn('IN').build(), 'work-right'),
    ).toMatchObject({ kind: 'blocks', evidence: 'You must be authorized to work in the US.' });
    expect(
      issue(remote('You must be authorized to work in the US.'), aProfile().livingIn('US').build(), 'work-right'),
    ).toBeUndefined();
    expect(
      issue(remote('US citizenship is required.'), aProfile().livingIn('IN').build(), 'work-right')?.text,
    ).toContain('citizenship');
  });

  it('is a question when the same posting offers a visa', () => {
    const job = inBerlin('Right to work in Germany needed, visa sponsorship available.');
    expect(issue(job, mover(), 'work-right')?.kind).toBe('check');
  });
});

describe('other limits', () => {
  it('a closed posting, a hybrid job sold as remote, hours, kind of contract', () => {
    const profile = aProfile()
      .livingIn('IN')
      .preferring({ timeZones: { from: 3, to: 8 }, employment: ['permanent'] })
      .build();
    const job = {
      ...aJob().titled('Tester').describedAs('Freelance contract. Core hours in PST.').build(),
      expiresAt: '2026-12-01T00:00:00Z',
      jobType: 'contract',
    };
    expect(judge(job, profile).issues.map((i) => [i.topic, i.kind])).toEqual([
      ['expired', 'blocks'],
      ['time-zone', 'check'],
      ['employment', 'check'],
    ]);
    expect(issue(aJob().titled('Tester (Hybrid)').remoteFor('India').build(), profile, 'arrangement')?.kind).toBe(
      'check',
    );
  });

  it('hybrid can be wanted without on-site, and the other way round', () => {
    const hybrid = aJob().titled('Tester (Hybrid)').onSiteIn('Pune').build();
    const office = aJob().titled('Tester').onSiteIn('Pune').build();
    const only = (preference: Partial<WorkPreference>) => aProfile().livingIn('IN').preferring(preference).build();
    const status = (preference: Partial<WorkPreference>) =>
      [hybrid, office].map((job) => judge(job, only(preference)).status);
    expect(status({ hybrid: true, onsite: false })).toEqual(['eligible', 'ineligible']);
    expect(status({ hybrid: false, onsite: true })).toEqual(['ineligible', 'eligible']);
  });
});

describe('salary, background and weights', () => {
  const paid = (salary: string) => ({ ...aJob().titled('SDET').describedAs('Java').build(), salary });
  const reasons = (job: Job, profile: Profile) => scorer.scoreAll([job], profile)[0]!.reasons.map((r) => r.text);
  const wants = mover({ salary: { min: 60_000, currency: 'EUR' } });

  it('salary counts only when both sides name one, in the same currency', () => {
    expect(reasons(paid('70k EUR'), wants)).toContain('Pays at least your minimum');
    expect(reasons(paid('50-65k EUR'), wants)).toContain('Its salary range reaches your minimum');
    expect(reasons(paid('30k EUR'), wants)).toContain('Pays less than your minimum');
    expect(reasons(paid('70k USD'), wants).join()).toContain('not compared');
  });

  it('industry and leadership count only when both sides state them', () => {
    const job = aJob()
      .titled('QA Lead')
      .describedAs('Lead a team of testers at a bank. Banking matters, payments too.')
      .build();
    const base = aProfile().withTitles('QA Lead').build();
    expect(reasons(job, { ...base, industries: ['Banking and finance'], leadership: true })).toEqual(
      expect.arrayContaining(['Your industry: Banking and finance', 'Asks for leadership, which your CV shows']),
    );
    expect(reasons(job, { ...base, leadership: false })).toContain('Asks for leadership, which your CV does not show');
    expect(reasons(job, base).join()).not.toMatch(/leadership|industry/);
  });

  it('weights change the balance: with the title at zero only the rest counts', () => {
    const job = aJob().titled('Baker').describedAs('Java and Selenium').build();
    const profile = aProfile().withTitles('Pilot').withSkills('Java', 'Selenium').build();
    const scoreWith = (title: number) =>
      new Scorer(
        undefined,
        () => TODAY,
        () => ({ title }),
      ).scoreAll([job], profile)[0]!.score;
    expect(scoreWith(0)).toBeGreaterThan(scoreWith(25));
  });
});
