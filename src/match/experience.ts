/**
 * The experience a posting asks for: at least, at most, and whether it is meant for people who start their career.
 *
 * Postings say this in many ways ("0-1 year", "up to 2 years", "recent graduates", "5+ years"), in the title or
 * anywhere in the text. Only statements about the applicant count: "you will mentor junior engineers" and "we have 20
 * years of experience" say nothing about who may apply, and "8 years preferred" is a wish, not a limit.
 */
import type { Level } from '../knowledge/titles';
import { levelOfTitle } from '../knowledge/titles';
import { quote, sentencesOf } from './sentences';

export type Audience = 'intern' | 'entry';

export interface ExperienceDemand {
  readonly min?: number;
  readonly max?: number;
  /** Set when the posting is meant for interns, or for graduates and beginners. */
  readonly audience?: Audience;
  /** "or equivalent experience": the years are not a hard limit. */
  readonly equivalent: boolean;
  /** The posting's own words. */
  readonly evidence?: string;
}

const NUMBER = String.raw`(\d{1,2}(?:\.\d)?)`;
const UNIT = String.raw`\+?\s*(?:years?|yrs?|jahre?n?)\b`;
const RANGE = new RegExp(String.raw`${NUMBER}\s*\+?\s*(?:-|–|—|to|bis)\s*${NUMBER}\s*${UNIT}`, 'i');
const AT_MOST = new RegExp(
  String.raw`\b(?:less than|fewer than|under|up to|at most|(?:no|not) more than|max(?:imum|imal|\.)?(?: of)?|bis zu)\s*${NUMBER}\s*${UNIT}`,
  'i',
);
const AT_LEAST = new RegExp(String.raw`${NUMBER}\s*${UNIT}`, 'i');
/** Words that make a number of years a statement about experience, near enough to the number. */
const AFTER = /^[^.\n]{0,60}?\b(?:experience|erfahrung|berufserfahrung|in a similar role|professional|background)/i;
const BEFORE = /(?:experience|erfahrung|exp)\b[^.\n]{0,40}$/i;
const ONLY_YEARS = new RegExp(String.raw`^\W*(?:${NUMBER}\s*\+?\s*(?:-|–|—|to|bis)\s*)?${NUMBER}\s*${UNIT}\W*$`, 'i');
const ABOUT_COMPANY =
  /\b(?:we|company|team|firm|agency)\s+(?:have|has|bring)\b|\bour\b[^.]{0,30}\byears\b|\bfounded\b|\bwith (?:over|more than) \d+ years[^.]{0,30}\b(?:we|our|the company)\b/i;
const WISH = /\b(?:preferred|preferably|ideally|nice to have|a plus|desirable|von vorteil|wünschenswert)\b/i;
const EQUIVALENT =
  /\b(?:or|oder)\s+(?:an?\s+)?(?:equivalent|comparable|similar|vergleichbar\w*)\b|\bequivalent (?:\w+ )?experience\b/i;

interface Years {
  readonly min?: number;
  readonly max?: number;
  readonly evidence: string;
  readonly equivalent: boolean;
}

function yearsIn(sentence: string, always = false): Years | undefined {
  if (ABOUT_COMPANY.test(sentence)) return undefined;
  for (const [regex, read] of [
    [RANGE, (a: number, b: number) => ({ min: a, max: b })],
    [AT_MOST, (a: number) => ({ max: a })],
    [AT_LEAST, (a: number) => ({ min: a })],
  ] as const) {
    const match = regex.exec(sentence);
    if (!match) continue;
    const before = sentence.slice(0, match.index);
    const after = sentence.slice(match.index + match[0].length);
    if (!always && !ONLY_YEARS.test(sentence) && !AFTER.test(after) && !BEFORE.test(before)) return undefined;
    // The wish must be about the years: "5 years of experience, ideally in a bank" still asks for five.
    const part = `${before.split(/[,;(]/).at(-1)}${match[0]}${after.split(/[,;)]/)[0]}`;
    if (WISH.test(part)) return undefined;
    const [a, b] = [Number(match[1]), Number(match[2])];
    if (a > 20 || (match[2] !== undefined && b < a)) return undefined;
    return { ...read(a, b), evidence: quote(sentence), equivalent: EQUIVALENT.test(sentence) };
  }
  return undefined;
}

const BEGINNERS =
  /\b(?:recent(?:ly)?[- ]graduat\w+|(?:new|fresh|university|college)[- ]grad(?:uate)?s?|freshers?\b|graduates? (?:program\w*|scheme|role|position|trainee|engineer|job|opening)|early[- ](?:in (?:your|their) )?career|entry[- ]level|(?:start|begin|launch|kick[- ]?start)(?:ing)? (?:your|their|a) career|first (?:professional )?job|no (?:prior |previous |professional )?(?:work )?experience (?:is )?(?:required|needed|necessary)(?! (?:with|in|of))|berufseinsteiger\w*|absolvent\w*|(?:for|as|seeking|looking for|hiring|welcome) (?:an? |our |motivated |enthusiastic )*(?:junior|graduate) \w+)/i;
/** Sentences that name beginners as someone else: colleagues to teach, one group of many, an earlier step. */
const OTHERS =
  /\b(?:mentor\w*|coach\w*|train(?:ing)? (?:our |new )?(?:junior|graduates)|supervis\w*|lead(?:ing)?|guid(?:e|ing)|support(?:ing)? (?:our )?junior|onboard\w*|senior|all levels|beyond|not (?:an? )?(?:entry|junior))\b/i;
const INTERNSHIP =
  /\bthis (?:\w+ ){0,3}(?:internship|apprenticeship|traineeship)\b|\b(?:internship|apprenticeship) (?:starts|lasts|runs|duration)\b/i;

/** Years and audience of a posting; undefined when it says nothing about experience. */
export function readExperience(title: string, description: string): ExperienceDemand | undefined {
  const sentences = sentencesOf(description);
  const years = [yearsIn(title, true), ...sentences.map((s) => yearsIn(s))].filter((y) => y !== undefined);
  // "5+ years in testing, 2+ years with Playwright": the larger number is the one that decides.
  const lowest = years.filter((y) => y.min !== undefined).sort((a, b) => (b.min ?? 0) - (a.min ?? 0))[0];
  const highest =
    lowest?.max === undefined ? years.find((y) => y.min === undefined && (y.max ?? 0) >= (lowest?.min ?? 0)) : lowest;
  const max = highest?.max;

  const level = levelOfTitle(title);
  const beginners = sentences.find((s) => BEGINNERS.test(s) && !OTHERS.test(s));
  const internship = sentences.find((s) => INTERNSHIP.test(s) && !OTHERS.test(s));
  const fromText = level === undefined || level === 'junior';
  // A posting that asks for three years or more is no beginner's job, whatever else it says.
  const beginnersFit = (lowest?.min ?? 0) < 3;
  const audience: Audience | undefined =
    level === 'intern' || (fromText && internship)
      ? 'intern'
      : level === 'junior' || (fromText && beginners && beginnersFit)
        ? 'entry'
        : undefined;

  const evidence = lowest?.evidence ?? highest?.evidence ?? (audience ? (internship ?? beginners) : undefined);
  if (!lowest && !highest && !audience) return undefined;
  return {
    ...(lowest?.min !== undefined ? { min: lowest.min } : {}),
    ...(max !== undefined ? { max } : {}),
    ...(audience ? { audience } : {}),
    equivalent: lowest?.equivalent ?? false,
    ...(evidence ? { evidence: quote(evidence) } : {}),
  };
}

/** "0-1 years", "5+ years", "up to 2 years", or "" when only the audience is known. */
export function describeYears({ min, max }: Pick<ExperienceDemand, 'min' | 'max'>): string {
  if (min !== undefined && max !== undefined) return `${min}-${max} years`;
  if (max !== undefined) return `up to ${max} years`;
  return min !== undefined ? `${min}+ years` : '';
}

const STATED_LEVEL =
  /\b(?:looking for|seeking|hiring|searching for|suchen|this is|as)\s+(?:an?\s+|eine[n]?\s+|our\s+(?:next\s+)?)?(?:\w+\s+){0,2}?((?:senior|lead|principal|staff|mid[- ]level|junior|entry[- ]level)\b[^.\n]{0,30})/i;

/** Level that the text states about the job itself, for the many titles without a level word. */
export function levelOfText(description: string): Level | undefined {
  const stated = sentencesOf(description)
    .filter((sentence) => !/\b(?:mentor\w*|report\w* to|work\w* (?:with|alongside)|team of)\b/i.test(sentence))
    .map((sentence) => STATED_LEVEL.exec(sentence)?.[1])
    .find(Boolean);
  return stated ? levelOfTitle(stated.replace(/\bstaff\b/i, 'staff engineer')) : undefined;
}
