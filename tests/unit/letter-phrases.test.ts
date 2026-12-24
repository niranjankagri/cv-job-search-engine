/** CV lines as sentences: other grammar, the same facts. */
import { describe, expect, it } from 'vitest';
import { parseProfile } from '../../src/cv/profile-parser';
import { asSentence, employerOf, mainPart } from '../../src/letter/phrases';
import { DEFAULT_LETTER_OPTIONS, LETTER_STYLES, writeLetter, type LetterStyle } from '../../src/letter/letter';
import { sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';
import { aTarget } from '../builders/target-builder';

const NAMES = ['Playwright', 'Selenium'];
const isName = (word: string) => NAMES.includes(word);

describe('a line of a cv as a sentence', () => {
  it.each([
    ['Built a Playwright framework for 3 web apps.', 'I built a Playwright framework for 3 web apps.'],
    ['Reduced test time by 40%; trained the team', 'I reduced test time by 40%.'],
    ['Successfully led a team of five', 'I successfully led a team of five.'],
    ['Responsible for release tests', 'I was responsible for release tests.'],
    ['API testing with REST Assured', 'My work has included API testing with REST Assured.'],
    ['Patient care on two wards', 'My work has included patient care on two wards.'],
    ['Selenium tests for the shop', 'My work has included Selenium tests for the shop.'],
    ['Automated tests in Java', 'My work has included automated tests in Java.'],
    ['I mentor two juniors', 'I mentor two juniors.'],
  ])('"%s"', (line, sentence) => expect(asSentence(line, isName)).toBe(sentence));

  it('shortens long lines at a comma, or not at all', () => {
    const long = `Built the tests for the shop, ${'and many other things '.repeat(8)}`;
    expect(mainPart(`${'Tested the payment service of the bank with care '.repeat(2)}, ${long}`)).not.toContain(
      'many other',
    );
    const whole = 'word '.repeat(50).trim();
    expect(mainPart(whole)).toBe(whole);
  });

  it.each([
    ['QA Engineer, Northwind Software (Pune)', 'QA Engineer', 'Northwind Software'],
    ['Nurse - City Hospital', 'Nurse', 'City Hospital'],
    ['Acme GmbH, QA Engineer', 'QA Engineer', 'Acme GmbH'],
    ['QA Engineer, 2019 - 2020', 'QA Engineer', undefined],
    ['Northwind Software', undefined, undefined],
  ])('employer in "%s"', (heading, title, employer) => expect(employerOf(heading, title)).toBe(employer));
});

describe('letters read like letters', () => {
  const write = (
    cv: 'software-tester' | 'nurse' | 'marketing-manager',
    style: LetterStyle,
    asks: string,
    title = 'QA Lead',
  ) => {
    const cvText = sampleCv(cv);
    return writeLetter({
      cvText,
      profile: parseProfile(cvText, TODAY),
      target: aTarget(title).asking(asks).build(),
      options: { ...DEFAULT_LETTER_OPTIONS, style },
      today: TODAY,
    });
  };
  const ASKS =
    'Responsibilities:\n- Build UI tests with Playwright.\nRequirements:\n- Playwright, Java and Kubernetes are required.';

  it.each(Object.keys(LETTER_STYLES) as LetterStyle[])(
    '%s: no list, no mechanical phrase, no bullet copied',
    (style) => {
      const { text } = write('software-tester', style, ASKS);
      expect(text).not.toMatch(/^- /m);
      expect(text).not.toMatch(/Of what you ask for|From my work:|I bring \d/);
      expect(text).not.toContain('Kubernetes');
      const bullets = sampleCv('software-tester').match(/^- .{60,}$/gm) ?? [];
      for (const bullet of bullets) expect(text).not.toContain(bullet.slice(2));
    },
  );

  it('takes up a responsibility of the posting that the cv covers, and only then', () => {
    expect(write('software-tester', 'professional', ASKS).text).toContain('"Build UI tests with Playwright"');
    const other = 'Responsibilities:\n- Weld pipes.\nRequirements:\n- Playwright is required.';
    expect(write('software-tester', 'professional', other).text).not.toContain('Weld');
  });

  it('two jobs get two letters', () => {
    const [a, b] = ['Playwright is required.', 'Java and TestNG are required.'].map(
      (asks) => write('software-tester', 'professional', asks).text,
    );
    expect(a).not.toBe(b);
  });

  it('a cv in another language lends no lines to an english letter, and the hint says so', () => {
    const cvText = `Anna Muster\nQA Engineer\nanna@example.com\nBERUFSERFAHRUNG\nQA Engineer, Muster GmbH\n03/2020 - heute\n${'- Ich habe die Tests für das Team mit Selenium und Java geschrieben und die Berichte für die Kunden und den Vertrieb erstellt.\n'.repeat(4)}`;
    const { text, hints } = writeLetter({
      cvText,
      profile: parseProfile(cvText, TODAY),
      target: aTarget('Tester').asking('Selenium is required.').build(),
      options: DEFAULT_LETTER_OPTIONS,
      today: TODAY,
    });
    expect(text).not.toContain('geschrieben');
    expect(hints.join()).toContain('Your CV is in German');
  });
});
