/**
 * Cover letter for one job, or a general one.
 *
 * The letter is put together from facts: the CV's jobs, its skills and results that fit the posting, and what the user
 * set about moving, permits and notice. Why someone wants the job cannot be read from a CV, so the motivation is the
 * user's own sentence or missing, and `hints` says what is worth adding by hand. A style changes the wording, the
 * order and the length, never the facts.
 */
import { readDetails, type Employment } from '../cv/cv-details';
import { countryByCode } from '../knowledge/places';
import { parsePlace } from '../match/place';
import type { Profile } from '../model/types';
import { unitLabel, unmet } from '../match/coverage';
import { labelIn, matchReport, readRequirement, skillWordings, type JobTarget } from '../resume/requirement';
import { originalResume } from '../resume/tailor';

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

/** The CV's bullets that fit the job best: results in numbers first, then those naming more of its skills. */
function bestResults(details: ReturnType<typeof readDetails>, asked: ReadonlySet<string>, max: number): string[] {
  const results = new Set(details.achievements);
  return details.employment
    .flatMap((job) => job.bullets)
    .map((text) => ({ text, fits: [...skillWordings(text).keys()].filter((name) => asked.has(name)).length }))
    .filter(({ text, fits }) => fits > 0 || (asked.size === 0 && results.has(text)))
    .sort((a, b) => Number(results.has(b.text)) - Number(results.has(a.text)) || b.fits - a.fits)
    .slice(0, max)
    .map(({ text }) => text);
}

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
  const proven = report.proven.map((skill) => skill.yourWord ?? skill.label);
  const strongest = [...new Set(proven.length > 0 ? proven : profile.skills.filter((s) => s.core).map((s) => s.name))];
  const skills = strongest.slice(0, style === 'technical' ? 8 : style === 'concise' ? 4 : 5);
  const asked = new Set(report.proven.map((skill) => skill.name));
  const results = bestResults(details, asked, style === 'concise' ? 1 : style === 'technical' ? 3 : 2);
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
  const background = [
    role && experience >= 1 ? `I bring ${years(experience)} of experience as ${role}.` : '',
    job?.heading ? `${job.current ? 'My current job is' : 'My most recent job was'} ${job.heading}.` : '',
  ].filter(Boolean);
  const match = skills.length
    ? general
      ? `My main skills are ${list(skills)}.`
      : `Of what you ask for, I have worked with ${list(skills)}.`
    : '';
  const proof = results.length ? [`From my work:`, ...results.map((text) => `- ${sentence(text)}`)].join('\n') : '';
  const leading = details.employment
    .flatMap((entry) => entry.bullets)
    .filter(
      (text) => /\b(?:led|lead|managed|mentored|team of|coached|supervised)\b/i.test(text) && !results.includes(text),
    );
  const lead = style === 'leadership' && leading[0] ? `On leading people: ${sentence(leading[0])}` : '';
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
      : 'I would welcome the chance to discuss how I can contribute. Thank you for your time.';

  const manager = options.hiringManager.trim();
  const { email, phone } = details.contact;
  const place = [profile.city, profile.countryCode && country(profile.countryCode)].filter(Boolean).join(', ');
  const date = today.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const sender = [profile.name, place, [email, phone].filter(Boolean).join(' | ')].filter(Boolean).join('\n');
  const receiver = [manager, target.company.trim()].filter(Boolean).join('\n');
  const subject = general ? '' : `Application: ${target.title.trim() || role}`;

  const body =
    style === 'leadership'
      ? [opening, motivation, background.join(' '), lead, match, proof]
      : style === 'technical'
        ? [opening, match, proof, background.join(' '), motivation]
        : style === 'concise'
          ? [[opening, ...background, match].filter(Boolean).join(' '), proof, motivation]
          : [opening, motivation, background.join(' '), match, proof, education, languages];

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
    results.length || !cvText ? '' : 'Your CV has no result that fits this job. Add one if you have it.',
    missing.length ? `Not mentioned, because your CV does not show it: ${list(missing.slice(0, 5))}.` : '',
  ].filter(Boolean);
  return { text, hints };
}

export function letterFileName(name: string | undefined, target: JobTarget, extension: string): string {
  const clean = (text: string) => text.match(/[\p{L}\p{M}\p{N}]+/gu)?.join('-') ?? '';
  const base = [clean(name ?? ''), 'Cover-Letter', clean(target.company || target.title)].filter(Boolean).join('-');
  return `${base.slice(0, 90).replace(/-+$/, '')}.${extension}`;
}
