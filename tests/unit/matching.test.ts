import { describe, expect, it } from 'vitest';
import { skillField } from '../../src/knowledge';
import { jobFeatures, languageDemands, requiredYears, writtenLanguage } from '../../src/match/job-features';
import { describePlace, parsePlace, placeIncludes, placeOfTitle } from '../../src/match/place';
import { ExcludeRule } from '../../src/match/rules/exclude-rule';
import { LanguageRule } from '../../src/match/rules/language-rule';
import { LocationRule } from '../../src/match/rules/location-rule';
import { ageInDays, RecencyRule } from '../../src/match/rules/recency-rule';
import { indexProfile, listOf, type ScoringRule } from '../../src/match/rules/rule';
import { SeniorityRule } from '../../src/match/rules/seniority-rule';
import { SkillRule } from '../../src/match/rules/skill-rule';
import { titleSimilarity, TitleRule } from '../../src/match/rules/title-rule';
import { GATED_MAX, LANGUAGE_CAP, Scorer, verdictOf } from '../../src/match/scorer';
import type { Job, Profile } from '../../src/model/types';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

/** Runs one rule for one job and profile. */
const run = (rule: ScoringRule, job: Job, profile: Profile) =>
  rule.evaluate({
    job,
    features: jobFeatures(job),
    index: indexProfile(profile, (n) => skillField(n) !== undefined),
    now: TODAY,
  });

const GERMAN_POSTING =
  'Wir suchen eine engagierte Person für unser Team in Hamburg. Du bist für die Planung und die Umsetzung von ' +
  'Kampagnen verantwortlich und arbeitest mit der Abteilung für Vertrieb zusammen. Wir bieten dir ein Büro in ' +
  'der Stadt, ein Team mit flachen Hierarchien und Raum für Ideen. Die Stelle ist ab sofort zu besetzen und wir ' +
  'freuen uns auf die Bewerbung. Bei uns ist das Arbeiten mit Kunden und Partnern nicht nur ein Job, sondern ' +
  'eine Leidenschaft, die wir mit dir teilen.';

describe('place', () => {
  it('reads countries, cities, regions and "anywhere"', () => {
    expect(parsePlace('USA, Canada').countries).toEqual(new Set(['US', 'CA']));
    expect(parsePlace('Berlin')).toMatchObject({ city: 'Berlin', countries: new Set(['DE']) });
    expect(parsePlace('EMEA').regions).toEqual(new Set(['europe', 'middle-east', 'africa']));
    expect(parsePlace('Americas').regions).toEqual(new Set(['north-america', 'latin-america']));
    expect(parsePlace('Worldwide').anywhere).toBe(true);
    expect(parsePlace('Mars Base One').unknown).toBe(true);
    for (const us of ['Centennial, CO', 'Field - New Jersey'])
      expect(parsePlace(us).countries).toEqual(new Set(['US']));
    expect(parsePlace('Vancouver, Canada').countries).toEqual(new Set(['CA']));
    expect(parsePlace('Pune, IN').countries).toEqual(new Set(['IN']));
  });

  it('includes a country directly, by region, or when open to all', () => {
    expect(placeIncludes(parsePlace('Europe'), 'PL')).toBe(true);
    expect(placeIncludes(parsePlace('US Only'), 'IN')).toBe(false);
    expect(placeIncludes(parsePlace('Anywhere'), 'BR')).toBe(true);
  });

  it('describes a place for explanations', () => {
    expect(describePlace(parsePlace('USA, Latin America'))).toBe('United States, Latin America');
  });
});

describe('posting features', () => {
  it('reads required years in several phrasings', () => {
    expect(requiredYears('You have 5+ years of experience in QA.')).toBe(5);
    expect(requiredYears('3-5 years of professional experience')).toBe(3);
    expect(requiredYears('Experience: at least 4 years')).toBe(4);
    expect(requiredYears('mindestens 2 Jahre Berufserfahrung')).toBe(2);
    expect(requiredYears('Founded 25 years ago.')).toBeUndefined();
  });

  it('tells required languages from nice-to-have ones', () => {
    expect(languageDemands('Fluent German is required. French is a plus.')).toEqual([
      { name: 'German', required: true },
      { name: 'French', required: false },
    ]);
    expect(languageDemands('Our office is near the German border.')).toEqual([]);
  });

  it('detects a posting written in German, not one in English', () => {
    expect(writtenLanguage(GERMAN_POSTING)).toBe('German');
    expect(writtenLanguage('We are looking for a tester. '.repeat(10))).toBeUndefined();
    expect(writtenLanguage('Kurz.')).toBeUndefined();
    expect(writtenLanguage('Vi söker en kock och du är van att laga mat för många. '.repeat(5))).toBe('Swedish');
    expect(writtenLanguage('Vi søger en kok, og du er vant til at lave mad for mange. '.repeat(5))).not.toBe('Swedish');
  });

  it('separates hard and soft skills', () => {
    const f = jobFeatures(aJob().describedAs('Python and SQL. Strong communication skills.').build());
    expect(f.hardSkills).toEqual(['Python', 'SQL']);
    expect(f.softSkills).toEqual(['Communication']);
  });
});

describe('skill rule', () => {
  const rule = new SkillRule();

  it('full points when the person has everything and enough of it', () => {
    const job = aJob().describedAs('Selenium, Java, SQL, Jenkins').build();
    const result = run(rule, job, aProfile().withSkills('Selenium', 'Java', 'SQL', 'Jenkins', 'Docker').build());
    expect(result.points).toBe(45);
  });

  it('partial points, with the missing skills named', () => {
    const job = aJob().describedAs('Selenium, Java, Kubernetes, Golang').build();
    const result = run(rule, job, aProfile().withSkills('Selenium', 'Java').build());
    expect(result.points).toBeCloseTo(45 * (0.55 * 0.5 + 0.45 * 0.5), 1);
    expect(result.reasons.map((r) => r.text)).toEqual([
      '2 of the 4 skills it names are yours: Selenium, Java',
      'Not in your profile: Kubernetes, Golang',
    ]);
  });

  it('other (non-core) skills count less than core skills', () => {
    const job = aJob().describedAs('Python and SQL').build();
    const core = run(rule, job, aProfile().withSkills('Python', 'SQL').build()).points;
    const other = run(rule, job, aProfile().withOtherSkills('Python', 'SQL').build()).points;
    expect(other).toBeLessThan(core);
  });

  it('finds skills the dictionary does not know', () => {
    const job = aJob().describedAs('Design in Canva and Miro').build();
    const result = run(rule, job, aProfile().withCustomSkills('Canva').build());
    expect(result.points).toBeGreaterThan(0);
    expect(result.reasons[0]?.text).toBe('Mentions your skills: Canva');
  });

  it('zero points with a clear reason when nothing matches', () => {
    expect(
      run(rule, aJob().describedAs('Welding and HVAC').build(), aProfile().withSkills('Java').build()),
    ).toMatchObject({
      points: 0,
      reasons: [{ kind: 'minus', text: 'None of your skills is named. It asks for Welding, HVAC' }],
    });
    expect(run(rule, aJob().describedAs('Nice team').build(), aProfile().build()).reasons[0]?.kind).toBe('info');
  });
});

describe('title rule', () => {
  it('similarity: same role, containment, synonyms, generic words', () => {
    expect(titleSimilarity('QA Engineer', 'Senior QA Engineer (m/w/d)')).toBe(1);
    expect(titleSimilarity('QA Engineer', 'QA Automation Engineer')).toBe(0.85);
    expect(titleSimilarity('Software Developer', 'Software Engineer')).toBe(1);
    expect(titleSimilarity('Sales Engineer', 'Software Engineer')).toBeLessThanOrEqual(0.3);
    expect(titleSimilarity('Nurse', 'Data Engineer')).toBe(0);
  });

  it('uses the best of the profile titles', () => {
    const profile = aProfile().withTitles('Barista', 'Registered Nurse').build();
    const result = run(new TitleRule(), aJob().titled('ICU Nurse').build(), profile);
    expect(result.reasons[0]?.text).toContain('"Registered Nurse"');
  });

  it('half points and a hint when the profile has no titles', () => {
    expect(run(new TitleRule(), aJob().build(), aProfile().withTitles().build()).points).toBe(12.5);
  });
});

describe('seniority rule', () => {
  const rule = new SeniorityRule();
  const senior = aProfile().withExperience(8, 'senior').build();

  it('same level 10, one step 5, further 0, unstated 7', () => {
    expect(run(rule, aJob().titled('Senior Tester').build(), senior).points).toBe(10);
    expect(run(rule, aJob().titled('QA Lead').build(), senior).points).toBe(5);
    expect(run(rule, aJob().titled('Junior Tester').build(), senior).points).toBe(0);
    expect(run(rule, aJob().titled('Tester').build(), senior).points).toBe(7);
  });

  it('pushes internships down for experienced people, not for juniors', () => {
    const intern = aJob().titled('Praktikant*in Marketing (m/w/d)').build();
    expect(run(rule, intern, senior)).toMatchObject({ points: -15, reasons: [{ kind: 'warning' }] });
    expect(run(rule, intern, aProfile().withExperience(1, 'junior').build()).points).toBe(5);
  });

  it('caps the points when the posting asks for more years than the person has', () => {
    const junior = aProfile().withExperience(2, 'junior').build();
    const result = run(rule, aJob().titled('Tester').describedAs('7+ years of experience').build(), junior);
    expect(result.points).toBe(2);
    expect(result.reasons[0]?.text).toBe('Asks for 7+ years, you have 2');
  });
});

describe('location rule', () => {
  const rule = new LocationRule();
  const inIndia = aProfile().livingIn('IN', 'Pune').build();

  it('remote: open worldwide, open to the region, closed to the country (blocked)', () => {
    expect(run(rule, aJob().remoteFor('Worldwide').build(), inIndia).points).toBe(10);
    expect(run(rule, aJob().remoteFor('APAC').build(), inIndia).points).toBe(10);
    const closed = run(rule, aJob().remoteFor('US Only').build(), inIndia);
    expect(closed).toMatchObject({ points: 0, blocked: true });
    expect(closed.reasons[0]?.text).toBe('Remote only for United States, you live in India');
  });

  it('remote with an unknown or no location limit: 7, not blocked', () => {
    expect(run(rule, aJob().remoteFor('Timezones overlapping with us').build(), inIndia)).toMatchObject({ points: 7 });
  });

  it('on-site: own city 10, own country 8, abroad blocked unless relocating', () => {
    expect(run(rule, aJob().onSiteIn('Pune').build(), inIndia).points).toBe(10);
    expect(run(rule, aJob().onSiteIn('Bengaluru').build(), inIndia).points).toBe(8);
    expect(run(rule, aJob().onSiteIn('Berlin').build(), inIndia)).toMatchObject({ points: 0, blocked: true });
    const relocating = aProfile().livingIn('IN').preferring({ relocate: true }).build();
    expect(run(rule, aJob().onSiteIn('Berlin').build(), relocating).points).toBe(4);
  });

  it('uses the board country hint when the location is not a known place', () => {
    const inGermany = aProfile().livingIn('DE').build();
    expect(run(rule, aJob().onSiteIn('Kleinstadt am See', 'DE').build(), inGermany).points).toBe(8);
  });

  it('follows the preferences: remote only blocks on-site, on-site only lowers remote', () => {
    const remoteOnly = aProfile().livingIn('IN').preferring({ onsite: false }).build();
    expect(run(rule, aJob().onSiteIn('Pune').build(), remoteOnly).blocked).toBe(true);
    const onsiteOnly = aProfile().livingIn('IN').preferring({ remote: false }).build();
    expect(run(rule, aJob().remoteFor('Worldwide').build(), onsiteOnly).points).toBe(3);
  });

  it('without a known home country nothing is blocked', () => {
    const nowhere = aProfile().livingIn(undefined).build();
    expect(run(rule, aJob().remoteFor('US Only').build(), nowhere).blocked).toBeUndefined();
    expect(run(rule, aJob().onSiteIn('Berlin').build(), nowhere).points).toBe(5);
  });
});

describe('language rule', () => {
  const rule = new LanguageRule();

  it('deducts for a posting written in a language the person lacks, and for required languages', () => {
    const profile = aProfile().speaking('German', 'A2').build();
    expect(run(rule, aJob().describedAs(GERMAN_POSTING).build(), profile).points).toBe(-15);
    expect(run(rule, aJob().describedAs('Fluent German required.').build(), profile).points).toBe(-10);
    expect(run(rule, aJob().describedAs(`${GERMAN_POSTING} Fluent French required.`).build(), profile).points).toBe(
      -20,
    );
  });

  it('no deduction for B2+ or a language without a level, and English is assumed', () => {
    expect(
      run(rule, aJob().describedAs('Fluent German required.').build(), aProfile().speaking('German', 'B2').build())
        .points,
    ).toBe(0);
    expect(
      run(rule, aJob().describedAs('Fluent German required.').build(), aProfile().speaking('German').build()).points,
    ).toBe(0);
    expect(run(rule, aJob().describedAs('Fluent English required.').build(), aProfile().build()).points).toBe(0);
  });

  it('notes a nice-to-have language without deducting', () => {
    const result = run(rule, aJob().describedAs('Spanish is a strong plus.').build(), aProfile().build());
    expect(result).toMatchObject({ points: 0, reasons: [{ kind: 'info', text: 'Spanish would be a plus' }] });
  });
});

describe('recency and exclude rules', () => {
  it('newer postings get more points', () => {
    const points = (iso?: string) => run(new RecencyRule(), aJob().postedOn(iso).build(), aProfile().build()).points;
    expect([points('2026-12-21T00:00:00Z'), points('2026-12-16T00:00:00Z'), points('2026-12-10T00:00:00Z')]).toEqual([
      5, 4, 3,
    ]);
    expect([points('2026-11-30T00:00:00Z'), points('2026-10-01T00:00:00Z'), points(undefined)]).toEqual([2, 1, 2]);
    expect(ageInDays('not a date', TODAY)).toBeUndefined();
  });

  it('excludes postings with an excluded word (whole words, any case)', () => {
    const profile = aProfile().excluding('night shift', 'unpaid').build();
    expect(run(new ExcludeRule(), aJob().describedAs('Some Night Shift work').build(), profile).excluded).toBe(true);
    expect(
      run(new ExcludeRule(), aJob().describedAs('Fully paid, unpaidable').build(), profile).excluded,
    ).toBeUndefined();
  });
});

describe('scorer', () => {
  const scorer = new Scorer(undefined, () => TODAY);
  const tester = aProfile()
    .withTitles('QA Engineer')
    .withSkills('Selenium', 'Java', 'TestNG', 'Jira', 'SQL')
    .withExperience(6, 'senior')
    .livingIn('IN', 'Pune')
    .build();

  it('ranks a fitting job above a poor one and explains the score', () => {
    const good = aJob()
      .titled('Senior QA Engineer')
      .describedAs('Selenium, Java, TestNG, SQL')
      .remoteFor('Worldwide')
      .build();
    const poor = aJob()
      .titled('Sales Manager')
      .describedAs('Salesforce and negotiation')
      .remoteFor('Worldwide')
      .build();
    const [first, second] = scorer.scoreAll([poor, good], tester);
    expect(first?.job).toBe(good);
    expect(first?.score).toBeGreaterThanOrEqual(90);
    expect(first?.verdict).toBe('strong');
    expect(first?.matchedSkills).toEqual(['Selenium', 'Java', 'TestNG', 'SQL']);
    expect(second?.score).toBeLessThanOrEqual(GATED_MAX);
    expect(second?.reasons.map((r) => r.text)).toContain('Neither your skills nor your roles: score capped');
  });

  it('puts jobs the person cannot take last, even with a high score', () => {
    const closed = aJob().titled('QA Engineer').describedAs('Selenium, Java').remoteFor('USA only').build();
    const open = aJob().titled('Accountant').describedAs('Java').remoteFor('Worldwide').build();
    const ranked = scorer.scoreAll([closed, open], tester);
    expect(ranked.map((r) => [r.job, r.blocked])).toEqual([
      [open, false],
      [closed, true],
    ]);
  });

  it('a posting that needs a language the person lacks is never a strong match', () => {
    const job = aJob().titled('QA Engineer').describedAs('Selenium, Java, TestNG, SQL. Fluent Dutch required.').build();
    const [result] = scorer.scoreAll([job], tester);
    expect(result?.score).toBe(LANGUAGE_CAP);
    expect(result?.verdict).toBe('good');
  });

  it('lists warnings first in the reasons', () => {
    const job = aJob().titled('QA Engineer').describedAs('Selenium. Fluent Dutch required.').build();
    expect(scorer.scoreAll([job], tester)[0]?.reasons[0]).toEqual({
      kind: 'warning',
      text: 'Asks for Dutch, not at B2+ in your profile',
    });
  });

  it('scores with any set of rules', () => {
    const onlyAge = new Scorer([new RecencyRule()], () => TODAY);
    expect(onlyAge.scoreAll([aJob().postedOn('2026-12-21T00:00:00Z').build()], tester)[0]?.score).toBe(100);
    expect(new Scorer([], () => TODAY).scoreAll([aJob().build()], tester)[0]?.score).toBe(0);
  });

  it('verdict bands', () => {
    expect([verdictOf(70), verdictOf(69), verdictOf(50), verdictOf(30), verdictOf(29)]).toEqual([
      'strong',
      'good',
      'good',
      'partial',
      'weak',
    ]);
    expect(listOf(['a', 'b', 'c'], 2)).toBe('a, b and 1 more');
  });
});

describe('a place named in the title', () => {
  it.each([
    ['Senior QA Engineer - US Remote', 'United States'],
    ['Content Specialist - Europe', 'Europe'],
    ['Nurse Practitioner - New Jersey (HYBRID)', 'United States'],
    ['Registered Nurse (US)', 'United States'],
  ])('%s -> %s', (title, place) => expect(describePlace(placeOfTitle(title)!)).toBe(place));

  it.each(['Marketing Advisor - UK Market', 'Global Payroll Lead', 'QA Engineer (m/f/d)', 'Nurse - Remote'])(
    '%s names no limit',
    (title) => expect(placeOfTitle(title)).toBeUndefined(),
  );

  it('closes a remote job filed under "Anywhere", and leaves a stated location alone', () => {
    const profile = aProfile().livingIn('IN').build();
    const blocked = (job: Job) => new Scorer(undefined, () => TODAY).scoreAll([job], profile)[0]?.blocked;
    expect(blocked(aJob().titled('QA Engineer - US Remote').remoteFor('Anywhere in the World').build())).toBe(true);
    expect(blocked(aJob().titled('QA Engineer - US Remote').remoteFor('India').build())).toBe(false);
  });
});
