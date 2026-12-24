/**
 * Cover letter for one job, or a general one.
 *
 * The letter is put together from facts: the CV's jobs, its skills and results that fit the posting, and what the user
 * set about moving, permits and notice. Why someone wants the job cannot be read from a CV, so the motivation is the
 * user's own sentence or missing, and `hints` says what is worth adding by hand. Lines of the CV become sentences
 * (letter/phrases.ts) without a change of facts. A style changes the wording, the
 * order and the length, never the facts.
 */
import { readDetails, type Employment } from '../cv/cv-details';
import { countryByCode } from '../knowledge/places';
import { isSoftSkill } from '../knowledge';
import { readDuties } from '../match/duties';
import { writtenLanguage } from '../match/job-features';
import { parsePlace } from '../match/place';
import type { Profile } from '../model/types';
import { unitLabel, unmet } from '../match/coverage';
import {
  labelIn,
  matchReport,
  readRequirement,
  skillWordings,
  type JobTarget,
  type MatchedSkill,
} from '../resume/requirement';
import { originalResume } from '../resume/tailor';
import { asSentence, employerOf } from './phrases';

export const LETTER_STYLES = {
  professional: 'Professional',
  concise: 'Concise',
  technical: 'Technical',
  leadership: 'Leadership',
  european: 'European application',
} as const;
export type LetterStyle = keyof typeof LETTER_STYLES;

/** What the CV cannot tell; every field may stay empty. */
export interface LetterOptions {
  readonly style: LetterStyle;
  readonly hiringManager: string;
  /** Why this company or job, in the user's own words. */
  readonly motivation: string;
  readonly availability: string;
  readonly mentionRelocation: boolean;
  readonly mentionWorkRight: boolean;
}

export const DEFAULT_LETTER_OPTIONS: LetterOptions = {
  style: 'professional',
  hiringManager: '',
  motivation: '',
  availability: '',
  mentionRelocation: true,
  mentionWorkRight: true,
};

export interface Letter {
  readonly text: string;
  readonly hints: readonly string[];
}

export interface LetterRequest {
  readonly cvText: string;
  readonly profile: Profile;
  readonly target: JobTarget;
  /** Where the job is, when known: decides what is said about moving and permits. */
  readonly location?: string;
  readonly options: LetterOptions;
  readonly today: Date;
}

const list = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const sentence = (text: string): string => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);
const country = (code: string): string => countryByCode(code)?.name ?? code;
const years = (value: number): string => `${Math.floor(value)} year${Math.floor(value) === 1 ? '' : 's'}`;

interface Result {
  readonly text: string;
  /** From an earlier job: told in the past. */
  readonly past: boolean;
  readonly employer?: string;
}

/** The CV's bullets that fit the job best: results in numbers first, then those naming more of its skills. */
function bestResults(details: ReturnType<typeof readDetails>, asked: ReadonlySet<string>, max: number): Result[] {
  const results = new Set(details.achievements);
  return details.employment
    .flatMap((job) => {
      const employer = employerOf(job.heading, job.title);
      return job.bullets.map((text) => ({ text, past: !job.current, ...(employer ? { employer } : {}) }));
    })
    .map((line) => ({ line, fits: [...skillWordings(line.text).keys()].filter((name) => asked.has(name)).length }))
    .filter(({ line, fits }) => fits > 0 || (asked.size === 0 && results.has(line.text)))
    .sort((a, b) => Number(results.has(b.line.text)) - Number(results.has(a.line.text)) || b.fits - a.fits)
    .slice(0, max)
    .map(({ line }) => line);
}

/** The results as one paragraph; the employer is named when it changes. */
function tell(results: readonly Result[]): string {
  let last: string | undefined;
  return results
    .map(({ text, employer, past }) => {
      const told = asSentence(text, isKnownName).replace(/^My work has included/, past ? 'My work included' : '$&');
      const isNew = employer !== undefined && employer !== last;
      last = employer;
      return isNew && /^(?:I|My) /.test(told) ? `At ${employer}, ${told.replace(/^My/, 'my')}` : told;
    })
    .join(' ');
}

const isKnownName = (word: string): boolean => skillWordings(word).size > 0;

/** "Patient care" becomes "patient care"; "Google Ads" and "Java" are names. */
const inSentence = (label: string): string =>
  /^[A-Z][a-z]+(?: [a-z]+)+$/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;

/** What the job asks for and the CV shows, in the posting's words where the CV uses them too. */
function matchText(skills: readonly MatchedSkill[], max: number): string {
  const same = skills.filter((s) => !s.yourWord).slice(0, max);
  const others = skills.flatMap((s) => (s.yourWord ? [s.yourWord] : [])).slice(0, Math.max(0, max - same.length));
  const [names, more] = [same.map((s) => inSentence(s.label)), [...new Set(others)]];
  const main =
    names.length === 0
      ? ''
      : `Your posting asks for ${list(names)}, ${names.length === 1 ? 'which has' : names.length === 2 ? 'and both have' : 'all of which have'} been part of my work.`;
  return [main, more.length ? `I have ${main ? 'also ' : ''}worked with ${list(more)}.` : ''].filter(Boolean).join(' ');
}

/** One of the posting's own responsibilities that names a skill the CV shows at work. */
function sharedDuty(text: string, asked: ReadonlySet<string>): string {
  const duty = readDuties(text).find(
    (line) => line.length <= 120 && [...skillWordings(line).keys()].some((name) => asked.has(name)),
  );
  return duty ? `The responsibility "${duty.replace(/[.;,]+$/, '')}" is close to what I have been doing.` : '';
}

/** "a QA Engineer", "an SDET": letters of an abbreviation are spoken one by one. */
function article(role: string): string {
  const [first = ''] = role.split(/[\s-]/);
  const abbreviation = /^[A-Z]{2,}$/.test(first);
  const vowel = abbreviation
    ? /^[AEFHILMNORSX]/.test(first)
    : /^[aeiou]/i.test(first) && !/^(?:uni|use|eu)/i.test(first);
  return `${vowel ? 'an' : 'a'} ${role}`;
}

const LEADS = /\b(?:led|lead|managed|mentored|team of|coached|supervised)\b/i;

const latest = (employment: readonly Employment[]): Employment | undefined =>
  employment.find((job) => job.current) ?? employment[0];

/** What to say about living elsewhere: only when the job is in another country, and only what the user set. */
function moving({ profile, location, options }: LetterRequest): string[] {
  const { preference, countryCode, city } = profile;
  const countries = [...parsePlace(location ?? '').countries];
  const abroad = countries.length > 0 && !!countryCode && !countries.includes(countryCode);
  if (!abroad) return [];
  const there = countries.map(country);
  const from = [city, countryCode && country(countryCode)].filter(Boolean).join(', ');
  const permitted = countries.filter((code) => preference.authorizedCountries?.includes(code)).map(country);
  return [
    options.mentionRelocation && preference.relocate
      ? `I currently live in ${from} and am ready to relocate to ${list(there)}.`
      : '',
    options.mentionWorkRight && permitted.length > 0 ? `I am authorised to work in ${list(permitted)}.` : '',
    options.mentionWorkRight && permitted.length === 0 && preference.needsVisa
      ? 'I would need visa sponsorship to take up the position.'
      : '',
  ].filter(Boolean);
}

export function writeLetter(request: LetterRequest): Letter {
  const { cvText, profile, target, options, today } = request;
  const { style } = options;
  const motivation = options.motivation.trim() && sentence(options.motivation);
  const details = readDetails(cvText, today);
  const requirement = readRequirement(target, profile);
  const report = matchReport(requirement, originalResume(cvText, profile));
  const missing = unmet(report.requirements).map(({ unit }) => unitLabel(unit, labelIn(requirement)));
  const general = !target.text.trim() && !target.title.trim();
  const own = profile.skills.filter((s) => s.core && !isSoftSkill(s.name)).map((s) => s.name);
  const room = style === 'technical' ? 8 : style === 'concise' ? 4 : 5;
  const asked = new Set(report.proven.map((skill) => skill.name));
  // The letter is in English: lines of a CV in another language would stand out in it.
  const foreign = writtenLanguage(cvText);
  const results = foreign ? [] : bestResults(details, asked, style === 'concise' ? 1 : style === 'technical' ? 3 : 2);
  const role = profile.titles[0] ?? profile.headline;
  const job = latest(details.employment);
  const experience = profile.relevantYears ?? profile.yearsOfExperience;
  const position = target.title.trim() ? `the ${target.title.trim()} position` : 'a position in my field';
  // It ends a sentence, so "Acme Inc." must not bring a second full stop.
  const company = target.company.trim().replace(/\.$/, '');
  const at = company ? ` at ${company}` : '';

  const opening =
    style === 'concise'
      ? `I am applying for ${position}${at}.`
      : general
        ? `I am writing to introduce myself as ${role ? `a candidate for ${role} roles` : 'a candidate'}.`
        : `I am writing to apply for ${position}${at}.`;
  const employer = job && employerOf(job.heading, job.title);
  const background = [
    role && experience >= 1 ? `I have ${years(experience)} of experience as ${article(role)}` : '',
    employer ? (job.current ? `currently at ${employer}` : `most recently at ${employer}`) : '',
  ].filter(Boolean);
  const about = background.length === 2 ? `${background.join(', ')}.` : '';
  const alone = background.length === 1 && role && experience >= 1 ? `${background[0]}.` : '';
  // "QA" in an application for "QA Lead" goes without saying.
  const inTitle = report.proven.filter((s) => !target.title.toLowerCase().includes(s.label.toLowerCase()));
  const beyondTitle = inTitle.length ? inTitle : report.proven;
  const match = general || report.proven.length === 0 ? '' : matchText(beyondTitle, room);
  const main = !match && own.length ? `My main skills are ${list(own.slice(0, room))}.` : '';
  const duty = style === 'concise' || !match ? '' : sharedDuty(target.text, asked);
  const proof = tell(results);
  const told = new Set(results.map((result) => result.text));
  const leading = details.employment
    .flatMap((entry) => entry.bullets)
    .find((text) => LEADS.test(text) && !told.has(text));
  const lead = style === 'leadership' && leading && !foreign ? asSentence(leading, isKnownName) : '';
  const education =
    style === 'european' && details.education[0]
      ? `Education: ${sentence(details.education.slice(0, 2).join(', '))}`
      : '';
  const languages =
    style === 'european' && profile.languages.length
      ? `Languages: ${list(profile.languages.map((l) => (l.level ? `${l.name} (${l.level})` : l.name)))}.`
      : '';
  const notice = profile.preference.noticeWeeks;
  const available = options.availability.trim()
    ? sentence(options.availability)
    : notice
      ? `My notice period is ${notice} week${notice === 1 ? '' : 's'}.`
      : '';
  const practical = [...moving(request), available].filter(Boolean).join(' ');
  const closing =
    style === 'concise'
      ? 'I would be glad to tell you more in a conversation.'
      : `I would welcome a conversation about the role${company && !general ? ` and about what I could contribute at ${company}` : ''}. Thank you for your time.`;

  const manager = options.hiringManager.trim();
  const { email, phone } = details.contact;
  const place = [profile.city, profile.countryCode && country(profile.countryCode)].filter(Boolean).join(', ');
  const date = today.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const sender = [profile.name, place, [email, phone].filter(Boolean).join(' | ')].filter(Boolean).join('\n');
  const receiver = [manager, target.company.trim()].filter(Boolean).join('\n');
  const subject = general ? '' : `Application: ${target.title.trim() || role}`;

  const experienced = about || alone;
  const join = (...parts: string[]) => parts.filter(Boolean).join(' ');
  const body =
    style === 'leadership'
      ? [join(opening, experienced), motivation, join(lead, proof), join(match || main, duty)]
      : style === 'technical'
        ? [join(opening, experienced), join(match || main, duty), proof, motivation]
        : style === 'concise'
          ? [join(opening, experienced, match || main), proof, motivation]
          : [join(opening, experienced), motivation, join(match || main, duty), proof, education, languages];

  const text = [
    sender,
    date,
    receiver,
    subject,
    manager ? `Dear ${manager},` : 'Dear Hiring Team,',
    ...body.map((part) => part.trim()),
    practical,
    closing,
    ['Kind regards', profile.name].filter(Boolean).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');

  const hints = [
    options.motivation.trim() ? '' : 'Say in a sentence or two why you want this job: only you know that.',
    manager || general ? '' : 'A name reads better than "Hiring Team": look for one in the posting.',
    foreign ? `Your CV is in ${foreign} and this letter in English, so no lines of the CV are in it.` : '',
    results.length || !cvText || foreign ? '' : 'Your CV has no result that fits this job. Add one if you have it.',
    missing.length ? `Not mentioned, because your CV does not show it: ${list(missing.slice(0, 5))}.` : '',
  ].filter(Boolean);
  return { text, hints };
}

export function letterFileName(name: string | undefined, target: JobTarget, extension: string): string {
  const clean = (text: string) => text.match(/[\p{L}\p{M}\p{N}]+/gu)?.join('-') ?? '';
  const base = [clean(name ?? ''), 'Cover-Letter', clean(target.company || target.title)].filter(Boolean).join('-');
  return `${base.slice(0, 90).replace(/-+$/, '')}.${extension}`;
}
