import { describe, expect, it } from 'vitest';
import { coveredMonths, findIntervals, parseMonth, yearsOfExperience } from '../../src/cv/experience-dates';
import { levelFrom, looksLikeName, parseProfile, skillItems } from '../../src/cv/profile-parser';
import { headingKind, splitSections } from '../../src/cv/sections';
import { TODAY } from '../builders/job-builder';
import { sampleCv } from '../builders/fixtures';

describe('sections', () => {
  it('recognises common headings in several spellings and languages', () => {
    expect(headingKind('WORK EXPERIENCE')).toBe('experience');
    expect(headingKind('Employment History:')).toBe('experience');
    expect(headingKind('## Technical Skills')).toBe('skills');
    expect(headingKind('Berufserfahrung')).toBe('experience');
    expect(headingKind('Sprachkenntnisse')).toBe('languages');
    expect(headingKind('I have experience in sales.')).toBeUndefined();
  });

  it('splits a heading with inline content ("Skills: Java, SQL")', () => {
    const sections = splitSections('Jane Roe\nSkills: Java, SQL\nEducation\nBSc');
    expect(sections.map((s) => [s.kind, s.lines])).toEqual([
      ['header', ['Jane Roe']],
      ['skills', ['Java, SQL']],
      ['education', ['BSc']],
    ]);
  });
});

describe('experience dates', () => {
  it('parses the usual date forms', () => {
    expect(parseMonth('Jan 2019', false)).toBe(2019 * 12);
    expect(parseMonth('Sept. 2020', false)).toBe(2020 * 12 + 8);
    expect(parseMonth('03/2017', false)).toBe(2017 * 12 + 2);
    expect(parseMonth('2021-11', false)).toBe(2021 * 12 + 10);
    expect(parseMonth('2018', true)).toBe(2018 * 12 + 11);
    expect(parseMonth('13/2017', false)).toBeUndefined();
    expect(parseMonth('Smarch 2017', false)).toBeUndefined();
  });

  it('counts overlapping jobs once', () => {
    const text = 'Jan 2020 - Dec 2021\nJul 2021 - Jun 2022 (side job)';
    expect(coveredMonths(findIntervals(text, TODAY))).toBe(30);
  });

  it('reads "present" and German "seit" as up to today', () => {
    expect(yearsOfExperience('Jan 2025 - present', TODAY)).toBe(2);
    expect(yearsOfExperience('seit 01/2024', TODAY)).toBe(3);
  });

  it('ignores ranges that end before they start, or lie in the future', () => {
    expect(findIntervals('2020 - 2018, 2030 - 2031', TODAY)).toEqual([]);
  });

  it('caps the total at 50 years', () => {
    expect(yearsOfExperience('1950 - present', TODAY)).toBe(50);
  });
});

describe('profile parser on the sample CVs', () => {
  it('software tester (India): titles, skills, years, languages, place', () => {
    const p = parseProfile(sampleCv('software-tester'), TODAY);
    expect(p.name).toBe('Alex Morgan');
    expect(p.titles.slice(0, 3)).toEqual(['QA Automation Engineer', 'Automation Engineer', 'QA Engineer']);
    expect(p.skills.filter((s) => s.core).map((s) => s.name)).toEqual(
      expect.arrayContaining(['Selenium', 'Playwright', 'Java', 'TypeScript', 'Jenkins', 'Docker']),
    );
    expect(p.yearsOfExperience).toBe(10.5);
    expect(p.level).toBe('senior');
    expect(p.languages).toContainEqual({ name: 'German', level: 'A2' });
    expect(p).toMatchObject({ city: 'Pune', countryCode: 'IN' });
  });

  it('nurse (Denmark): a non-IT profile from a CV with different headings', () => {
    const p = parseProfile(sampleCv('nurse'), TODAY);
    expect(p.titles[0]).toBe('Registered Nurse');
    expect(p.skills.map((s) => s.name)).toEqual(
      expect.arrayContaining(['Patient care', 'Medication administration', 'Basic life support', 'Infection control']),
    );
    expect(p.languages).toEqual([
      { name: 'Danish', level: 'native' },
      { name: 'English', level: 'C1' },
      { name: 'German', level: 'A1' },
    ]);
    expect(p).toMatchObject({ city: 'Copenhagen', countryCode: 'DK' });
  });

  it('marketing manager (Germany): keeps skills the dictionary does not know from the skills section', () => {
    const p = parseProfile(sampleCv('marketing-manager'), TODAY);
    expect(p.skills).toContainEqual({ name: 'Canva', core: true, source: 'cv-skills-section' });
    expect(p.yearsOfExperience).toBe(8);
    expect(p).toMatchObject({ city: 'Berlin', countryCode: 'DE' });
  });

  it('never stores contact details: no e-mail or phone in the profile', () => {
    const json = JSON.stringify(parseProfile(sampleCv('software-tester'), TODAY));
    expect(json).not.toMatch(/@example\.com|98765/);
  });

  it('copes with a CV without any headings', () => {
    const p = parseProfile('Chris Doe\nBarista\nLisbon\nI make coffee and run the POS since 2022.', TODAY);
    expect(p.titles).toEqual(['Barista']);
    expect(p.countryCode).toBe('PT');
    expect(p.skills.map((s) => s.name)).toContain('Point of sale');
  });

  it('uses the headline when the dictionary knows no title in it', () => {
    const p = parseProfile('Kim Park\nAgile Coach | Speaker\nSeoul\nTen years of coaching teams.', TODAY);
    expect(p.titles[0]).toBe('Agile Coach');
  });
});

describe('helpers', () => {
  it('tells names from titles', () => {
    expect(looksLikeName('María José García')).toBe(true);
    expect(looksLikeName('Senior Data Analyst')).toBe(false);
    expect(looksLikeName('alex')).toBe(false);
  });

  it('splits skill lines with labels and separators', () => {
    expect(skillItems(['Tools: Figma; Canva | Miro', '• CI/CD, Docker (basic)'])).toEqual([
      'Figma',
      'Canva',
      'Miro',
      'CI/CD',
      'Docker',
    ]);
  });

  it('derives the level from years, raised by a lead title', () => {
    expect(levelFrom(1, ['Developer'])).toBe('junior');
    expect(levelFrom(4, ['Developer'])).toBe('mid');
    expect(levelFrom(9, ['Developer'])).toBe('senior');
    expect(levelFrom(4, ['Head of Sales'])).toBe('executive');
    expect(levelFrom(12, ['Junior Developer'])).toBe('senior');
  });
});
