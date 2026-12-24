import { describe, expect, it } from 'vitest';
import { parseProfile } from '../../src/cv/profile-parser';
import {
  DEFAULT_LETTER_OPTIONS,
  LETTER_STYLES,
  letterFileName,
  writeLetter,
  type LetterOptions,
  type LetterStyle,
} from '../../src/letter/letter';
import type { WorkPreference } from '../../src/model/types';
import { inventions } from '../../src/ai/assistant';
import { sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';
import { aTarget } from '../builders/target-builder';

const cvText = sampleCv('software-tester');
const profile = parseProfile(cvText, TODAY);
const target = aTarget('QA Lead')
  .asking('Requirements:\n- Playwright and TypeScript\n- Kubernetes\nYou lead a team.')
  .build();

const letter = (options: Partial<LetterOptions> = {}, preference: Partial<WorkPreference> = {}, location?: string) =>
  writeLetter({
    cvText,
    profile: { ...profile, preference: { ...profile.preference, ...preference } },
    target,
    ...(location ? { location } : {}),
    options: { ...DEFAULT_LETTER_OPTIONS, ...options },
    today: TODAY,
  });

describe('cover letter', () => {
  it('names the job, the matching skills and a fitting result, with contact details from the CV', () => {
    const { text } = letter();
    expect(text).toContain('I am writing to apply for the QA Lead position at Example Ltd.');
    expect(text).toMatch(/Your posting asks for .*Playwright.* been part of my work\./);
    expect(text).toContain('I built a Playwright and TypeScript framework for 3 web apps');
    expect(text).toContain('alex.morgan@example.com | +91 98765 43210');
    expect(text).toContain('22 December 2026');
  });

  it.each(Object.keys(LETTER_STYLES) as LetterStyle[])('style %s claims nothing the CV does not say', (style) => {
    const { text, hints } = letter({ style });
    const invented = inventions(`${cvText}\n${target.title}`, text).filter((word) => !/^(?:22|2026|10)$/.test(word));
    expect(invented).toEqual([]);
    expect(text).not.toContain('Kubernetes');
    expect(hints.join(' ')).toContain('your CV does not show it: Kubernetes');
  });

  it('the styles differ: concise is shorter, European adds education and languages', () => {
    expect(letter({ style: 'concise' }).text.length).toBeLessThan(letter().text.length);
    const european = letter({ style: 'european' }).text;
    expect(european).toContain('Education: ');
    expect(european).toContain('Hindi (native)');
  });

  it('a company name with a full stop does not end the sentence twice', () => {
    const { text } = writeLetter({
      cvText,
      profile,
      target: { ...target, company: 'Acme Inc.' },
      options: DEFAULT_LETTER_OPTIONS,
      today: TODAY,
    });
    expect(text).toContain('position at Acme Inc. I have');
    expect(text).not.toContain('..');
  });

  it('manager and motivation are the user\u2019s; the hints ask for them while they are missing', () => {
    expect(letter().hints[0]).toContain('why you want this job');
    const { text, hints } = letter({ hiringManager: 'Dr Lee', motivation: ' I use your product every day' });
    expect(text).toContain('Dear Dr Lee,');
    expect(text).toContain('I use your product every day.');
    expect(hints).toHaveLength(1);
  });

  it('moving and permits: only for a job abroad, and only what the user set', () => {
    const wants = { relocate: true, needsVisa: true };
    expect(letter({}, wants, 'Pune, India').text).not.toMatch(/relocate|visa/);
    expect(letter({}, wants).text).not.toMatch(/relocate|visa/);
    const abroad = letter({}, wants, 'Berlin, Germany').text;
    expect(abroad).toContain('ready to relocate to Germany');
    expect(abroad).toContain('need visa sponsorship');
    expect(letter({}, { ...wants, authorizedCountries: ['DE'] }, 'Berlin, Germany').text).toContain(
      'I am authorised to work in Germany.',
    );
    expect(letter({ mentionRelocation: false, mentionWorkRight: false }, wants, 'Berlin, Germany').text).not.toMatch(
      /relocate|visa/,
    );
  });

  it('notice period, and a general letter without a job', () => {
    expect(letter({}, { noticeWeeks: 4 }).text).toContain('My notice period is 4 weeks.');
    expect(letter({ availability: 'I can start in March' }, { noticeWeeks: 4 }).text).toContain(
      'I can start in March.',
    );
    const general = writeLetter({
      cvText,
      profile,
      target: { title: '', company: '', text: '' },
      options: DEFAULT_LETTER_OPTIONS,
      today: TODAY,
    });
    expect(general.text).toContain('I am writing to introduce myself');
    expect(general.text).not.toContain('Application:');
  });

  it('file name', () => {
    expect(letterFileName('Alex Morgan', target, 'pdf')).toBe('Alex-Morgan-Cover-Letter-Example-Ltd.pdf');
  });
});
