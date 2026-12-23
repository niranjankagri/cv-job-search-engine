/** Contact, employment history, achievements and the confidence shown next to each part of the profile. */
import { describe, expect, it } from 'vitest';
import { isAchievement, readDetails } from '../../src/cv/cv-details';
import { parseProfile } from '../../src/cv/profile-parser';
import { sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';

describe('details of a CV', () => {
  it('nurse: contact, both jobs with dates and bullets, education, certificates', () => {
    const details = readDetails(sampleCv('nurse'), TODAY);
    expect(details.contact).toEqual({ email: 'maria.jensen@example.com', links: [] });
    expect(details.employment.map((job) => [job.title, job.from, job.to, job.current, job.bullets.length])).toEqual([
      ['Nurse', '2019-01', '2026-12', true, 4],
      ['Nurse', '2016-01', '2019-12', false, 2],
    ]);
    expect(details.education[0]).toContain('Bachelor of Nursing');
    expect(details.certifications[0]).toContain('ACLS');
  });

  it('phone and profile links from the header', () => {
    const cv =
      'Jo Roe\nQA Engineer\n+45 12 34 56 78 | https://www.linkedin.com/in/jo-roe | github.com/joroe\n\nExperience\nTester, Acme\n2020 - present';
    expect(readDetails(cv, TODAY).contact).toEqual({
      phone: '+45 12 34 56 78',
      links: ['https://www.linkedin.com/in/jo-roe', 'github.com/joroe'],
    });
  });

  it('marketing manager: results in numbers are achievements, dates are not', () => {
    const details = readDetails(sampleCv('marketing-manager'), TODAY);
    expect(details.achievements[0]).toContain('140%');
    expect(isAchievement('Reduced the regression run from 8 hours to 2')).toBe(true);
    expect(isAchievement('Improved the process in 2019')).toBe(false);
    expect(isAchievement('Wrote test plans')).toBe(false);
  });
});

describe('experience and skills over time', () => {
  const cv = [
    'Jo Roe',
    'QA Engineer',
    'Experience',
    'QA Engineer, Acme',
    '2021 - present',
    '- Playwright tests at a bank for its payments',
    'QA Engineer, Beta',
    '2020 - 2022',
    '- Selenium tests, led a team of 3 testers',
    'Chef, Hotel Gamma',
    '2010 - 2015',
    '- Menu planning',
  ].join('\n');
  const profile = parseProfile(cv, TODAY);

  it('overlapping jobs count once; years in the profession are counted apart', () => {
    expect(profile.yearsOfExperience).toBe(13);
    expect(profile.relevantYears).toBe(7);
  });

  it('tells skills of today from earlier ones', () => {
    const current = Object.fromEntries(profile.skills.map((s) => [s.name, s.current]));
    expect(current).toMatchObject({ Playwright: true, Selenium: false });
  });

  it('industry and leadership', () => {
    expect(profile).toMatchObject({ industries: ['Banking and finance'], leadership: true });
  });

  it('says how sure it is', () => {
    expect(profile.confidence).toMatchObject({
      name: 'high',
      titles: 'high',
      years: 'high',
      languages: 'low',
      location: 'low',
    });
  });
});
