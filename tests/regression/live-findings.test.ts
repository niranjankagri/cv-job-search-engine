/**
 * What went wrong in searches on the real boards, rebuilt with made-up postings. Each case was a job shown as a strong
 * match, or as open to the person, although it was neither.
 */
import { describe, expect, it } from 'vitest';
import { parsePlace } from '../../src/match/place';
import { skillRequirements } from '../../src/match/requirements';
import { Scorer } from '../../src/match/scorer';
import type { Job, Profile } from '../../src/model/types';
import { aJob, TODAY } from '../builders/job-builder';
import { graduateTester, seniorTester } from '../builders/personas';
import { aProfile } from '../builders/profile-builder';

const score = (job: Job, profile: Profile) => new Scorer(undefined, () => TODAY).scoreAll([job], profile)[0]!;
const senior = seniorTester().build();
const SKILLS = 'Requirements: Java, Selenium, Playwright, SQL and Jenkins.';

describe('experience of the candidate against the posting', () => {
  const posting = (title: string, years: string) =>
    aJob().titled(title).describedAs(`${SKILLS}\n${years}`).remoteFor('India').build();

  it.each([
    ['QA Engineer', '0-1 year of experience. Fresh graduates welcome.'],
    ['Graduate QA Engineer', 'For recent graduates.'],
    ['Junior QA Engineer', '1-2 years of experience.'],
    ['QA Intern', 'Internship of six months.'],
  ])('ten years are no strong match for "%s" (%s)', (title, years) => {
    expect(score(posting(title, years), senior).verdict).not.toBe('strong');
  });

  it('a graduate is no strong match for a senior job, and the same graduate job fits them better', () => {
    const graduate = graduateTester().build();
    const lead = score(posting('Senior QA Engineer', 'At least 8 years of experience.'), graduate);
    const first = score(posting('Junior QA Engineer', '0-1 year of experience.'), graduate);
    expect(lead.verdict).not.toBe('strong');
    expect(first.score).toBeGreaterThan(lead.score);
  });

  it('the job at the own level stays on top', () => {
    const own = score(posting('Senior QA Automation Engineer', '8+ years of experience.'), senior);
    const low = score(posting('Senior QA Automation Engineer', '0-1 year of experience.'), senior);
    expect(own.verdict).toBe('strong');
    expect(own.score).toBeGreaterThan(low.score);
  });
});

describe('open from where the person lives', () => {
  const at = (builder: ReturnType<typeof aJob>) =>
    score(builder.titled('Senior QA Engineer').describedAs(SKILLS).build(), senior).eligibility;

  it.each([
    ['Worldwide', 'eligible'],
    ['India', 'eligible'],
    ['Europe', 'check'],
    ['Germany', 'check'],
    ['', 'check'],
    ['Guatemala', 'ineligible'],
    ['Panama', 'ineligible'],
    ['Santo Domingo', 'ineligible'],
    ['Remote - Armenia', 'ineligible'],
  ])('remote for "%s": %s', (location, status) => {
    expect(at(aJob().remoteFor(location)).status).toBe(status);
  });

  it.each(['Hybrid', 'Columbus, IN', 'Head office'])(
    'a workplace in an unknown country ("%s") is a question, not an open job',
    (location) => {
      const nurse = aProfile().withTitles('Registered Nurse').livingIn('DK', 'Copenhagen').preferring({ onsite: true });
      const result = score(aJob().titled('Registered Nurse').onSiteIn(location).build(), nurse.build());
      expect(result.eligibility.status).toBe('check');
      expect(result.eligibility.issues[0]?.text).toContain('not clear');
    },
  );

  it.each([
    ['ANZ', ['AU', 'NZ']],
    ['DACH', ['DE', 'AT', 'CH']],
    ['Benelux', ['BE', 'NL', 'LU']],
  ])('"%s" stands for its countries', (text, codes) => {
    expect([...parsePlace(text).countries].sort()).toEqual([...codes].sort());
  });
});

describe('testing metal is not testing software', () => {
  it.each([
    ['Non-Destructive Testing Technician', 'Ultrasonic and radiographic testing of welds. ASNT level II.'],
    ['Quality Inspector', 'Inspect machined parts with calipers on the production line.'],
    ['Laboratory Test Technician', 'Test soil and concrete samples.'],
  ])('%s', (title, text) => {
    const { verdict, score: points } = score(aJob().titled(title).describedAs(text).remoteFor('India').build(), senior);
    expect(points).toBeLessThan(40);
    expect(verdict).toBe('weak');
  });
});

describe('a nurse in Denmark (search of 25 Dec 2026)', () => {
  const nurseIn = (country: string) =>
    aProfile()
      .withTitles('Registered Nurse')
      .withSkills('Nursing', 'Patient care')
      .withExperience(11, 'senior')
      .livingIn(country)
      .build();
  const at = (location: string, text: string, person = nurseIn('DK')) =>
    score(aJob().titled('Registered Nurse').remoteFor(location).describedAs(text).build(), person).eligibility;

  it.each(['Location: Remote (Mexico)', 'Location: United States, Remote', '**Location:** Remote, Canada'])(
    'a board that only says "Remote" does not hide the place in the text (%s)',
    (line) => {
      const { status, scope } = at('Remote', `Role Type: Contractor\n${line}\nYou review care plans.`);
      expect({ status, scope }).toEqual({ status: 'ineligible', scope: 'country' });
    },
  );

  it.each(['Location: Remote or Berlin', 'Location: Berlin / Remote', 'Location: Remote'])(
    'a place that is only one of the choices is no limit (%s)',
    (line) => expect(at('Remote', line).scope).toBe('unstated'),
  );

  it.each([
    'Compact multi-state licensure (RN compact) required',
    'An active RN license with NLC (Nurse Licensure Compact) multi-state privileges',
    'You hold an active 50-state license',
  ])('a licence of the United States is a question for someone elsewhere (%s)', (text) => {
    const elsewhere = at('Worldwide', text);
    expect(elsewhere.status).toBe('check');
    expect(elsewhere.issues[0]).toMatchObject({ topic: 'licence', evidence: text });
    expect(at('Worldwide', text, nurseIn('US')).status).toBe('eligible');
  });

  it('a multi-state company asks for no licence', () => {
    expect(at('Worldwide', 'We run clinics in a multi-state network.').status).toBe('eligible');
  });

  it('a notice about the data of applicants names no required skill', () => {
    const notice =
      'We retain candidate information for as long as necessary to support our recruiting process and comply with the law.';
    expect(skillRequirements('', [], notice)).toEqual([]);
    const recruiter = skillRequirements('', [], 'Experience with recruiting is required.');
    expect(recruiter.map((r) => r.necessity)).toEqual(['mandatory']);
  });
});

describe('the number of skills and the names beside it', () => {
  it('a skill the posting does not ask for is not counted among those it does', () => {
    const person = aProfile().withSkills('Java', 'SQL').withCustomSkills('Quillwork Suite').build();
    const job = aJob().describedAs('Java and SQL are required. Our team likes Quillwork Suite.').build();
    const text = score(job, person).breakdown.find((r) => r.rule === 'skills')?.reasons[0]?.text;
    expect(text).toBe('2 of the 2 skills it names are yours: Java, SQL. Also in the text: Quillwork Suite');
  });
});

describe('an automation engineer in India (search of 25 Dec 2026)', () => {
  const at = (location: string, text = '') =>
    score(aJob().titled('QA Engineer').remoteFor(location).describedAs(text).build(), seniorTester().build())
      .eligibility;

  it('a country code at the end of the place is read', () => {
    expect(at('Quezon City, Remote, PH').scope).toBe('country');
    expect(at('Remote, PH').status).toBe('ineligible');
  });

  it.each(['AR', 'Remote, IN', 'Remote, DE'])('a code that is also a state of the US stays as it was (%s)', (code) => {
    expect([...parsePlace(code).countries]).not.toContain(code.slice(-2));
  });

  it.each(['Remote - QA', 'Remote, IT', 'Remote, HR'])('a department is no country (%s)', (place) => {
    expect(parsePlace(place).countries.size).toBe(0);
    expect(at(place).status).not.toBe('ineligible');
    expect(at('Remote', `Location: ${place}`).status).not.toBe('ineligible');
  });

  it('a first line "Remote (LATAM)" says who may apply; "Remote (US hours)" does not', () => {
    expect(at('Remote', 'Senior QA Engineer\nRemote (LATAM) · Full-time or contractor').scope).toBe('region');
    expect(at('Remote', 'Remote (US hours) · Full-time').scope).toBe('unstated');
  });

  it('a law about exports is no skill in administration', () => {
    const text = 'Under the Export Administration Regulations (EAR) the company is required to ensure compliance.';
    expect(skillRequirements('', [], text)).toEqual([]);
  });

  it('with alternatives the names are not presented as the number that is met', () => {
    const job = aJob().describedAs('Java or Python is required. Selenium or Playwright is required.').build();
    const person = aProfile().withSkills('Java', 'Python', 'Selenium', 'Playwright').build();
    const text = score(job, person).breakdown.find((r) => r.rule === 'skills')?.reasons[0]?.text;
    expect(text).toBe('You meet 2 of its 2 skill requirements, with Java, Python, Selenium, Playwright');
  });
});
