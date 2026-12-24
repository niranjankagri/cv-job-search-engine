/**
 * What went wrong in searches on the real boards, rebuilt with made-up postings. Each case was a job shown as a strong
 * match, or as open to the person, although it was neither.
 */
import { describe, expect, it } from 'vitest';
import { parsePlace } from '../../src/match/place';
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
