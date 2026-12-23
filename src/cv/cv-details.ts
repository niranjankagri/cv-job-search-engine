/**
 * The parts of a CV that the documents need and the search does not: contact details, employment history, education,
 * certificates and achievements. They are personal, so they are never part of the stored profile: they are read from the
 * CV's text whenever a document needs them.
 */
import { titleMatcher } from '../knowledge';
import { industriesOf } from '../knowledge/industries';
import { relation, roleFamily } from '../knowledge/role-families';
import { mentionsLeadership } from '../match/job-features';
import { titleSimilarity } from '../match/rules/title-rule';
import { experienceLines, plainLines } from './cv-lines';
import { coveredMonths, findIntervals, withoutDateRanges, type Interval } from './experience-dates';
import { linesOf, splitSections, type Section } from './sections';

export interface Contact {
  readonly email?: string;
  readonly phone?: string;
  readonly links: readonly string[];
}

export interface Employment {
  /** The title line as the CV has it: role, employer and often the place. */
  readonly heading: string;
  /** Known job title in it, if any. */
  readonly title?: string;
  /** "2019-04"; undefined when the CV gives no dates. */
  readonly from?: string;
  readonly to?: string;
  readonly current: boolean;
  readonly bullets: readonly string[];
}

export interface CvDetails {
  readonly contact: Contact;
  readonly employment: readonly Employment[];
  readonly education: readonly string[];
  readonly certifications: readonly string[];
  /** Lines of the experience that state a result in numbers. */
  readonly achievements: readonly string[];
}

export type Confidence = 'high' | 'medium' | 'low';
export type ConfidenceField = 'name' | 'titles' | 'skills' | 'years' | 'languages' | 'location';

const month = (index: number): string => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;

export function readContact(sections: readonly Section[]): Contact {
  const text = linesOf(sections, 'header').join('\n');
  const email = /[\w.+-]+@[\w-]+\.[\w.-]*\w/.exec(text)?.[0];
  const phone = /\+?\(?\d[\d\s()/.-]{7,}\d/.exec(text)?.[0]?.trim();
  const links = [
    ...text.matchAll(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com|gitlab\.com|xing\.com)\/[\w./-]+/gi),
  ];
  return { ...(email ? { email } : {}), ...(phone ? { phone } : {}), links: links.map((match) => match[0]) };
}

/** A number that measures something: "reduced run time by 60%", "a team of 5", "EUR 40k". Years do not count. */
const RESULT =
  /\d+(?:[.,]\d+)?\s*(?:%|x\b|k\b|m\b|percent|hours?|days?|minutes?)|[€$£]\s?\d|\b(?:EUR|USD|GBP|INR)\s?\d/i;
const CHANGE =
  /\b(?:reduc|increas|grew|grow|cut|sav|improv|rais|lower|doubl|tripl|achiev|won|award|deliver|launch|speed|halv)\w*/i;
export const isAchievement = (line: string): boolean =>
  RESULT.test(line) || (CHANGE.test(line) && /\b\d{1,3}\b/.test(line.replace(/\b(?:19|20)\d\d\b/g, '')));

export function readEmployment(sections: readonly Section[], today: Date): Employment[] {
  const jobs: { heading: string[]; interval?: Interval; bullets: string[] }[] = [];
  let open = false;
  for (const line of experienceLines(linesOf(sections, 'experience'))) {
    const isHead = line.kind === 'entry' || line.kind === 'detail';
    if (isHead && !open) jobs.push({ heading: [], bullets: [] });
    open = isHead;
    const job = jobs.at(-1);
    if (!job) continue;
    if (!isHead) {
      job.bullets.push(line.text);
      continue;
    }
    const interval = findIntervals(line.text, today)[0];
    if (interval) job.interval ??= interval;
    const text = withoutDateRanges(line.text)
      .replace(/[\s,|(–-]+$|\(\s*\)$/, '')
      .trim();
    if (text) job.heading.push(text);
  }
  const now = today.getFullYear() * 12 + today.getMonth();
  return jobs.map(({ heading, interval, bullets }): Employment => {
    const title = titleMatcher().find(heading.join('\n'))[0]?.name;
    return {
      heading: heading.join(', '),
      ...(title ? { title } : {}),
      ...(interval ? { from: month(interval.start), to: month(interval.end) } : {}),
      current: interval?.end === now,
      bullets,
    };
  });
}

const monthIndex = (text: string): number => Number(text.slice(0, 4)) * 12 + Number(text.slice(5, 7)) - 1;

/** Years in jobs of the person's main profession; overlapping jobs count once. Undefined without a dated job. */
export function relevantYears(employment: readonly Employment[], titles: readonly string[]): number | undefined {
  const [main] = titles;
  if (!main) return undefined;
  const dated = employment.filter((job) => job.from && job.to);
  if (dated.length === 0) return undefined;
  const fits = (heading: string) => {
    const related = relation(roleFamily(main), roleFamily(heading));
    return related === 'same' || related === 'related' || titleSimilarity(main, heading) >= 0.5;
  };
  const intervals = dated
    .filter((job) => fits(job.title ?? job.heading))
    .map((job) => ({ start: monthIndex(job.from ?? ''), end: monthIndex(job.to ?? '') }));
  return Math.round((coveredMonths(intervals) / 12) * 10) / 10;
}

export function readDetails(cvText: string, today: Date): CvDetails {
  const sections = splitSections(cvText);
  const employment = readEmployment(sections, today);
  const texts = (kind: 'education' | 'certifications') => plainLines(linesOf(sections, kind)).map((line) => line.text);
  return {
    contact: readContact(sections),
    employment,
    education: texts('education'),
    certifications: texts('certifications'),
    achievements: employment
      .flatMap((job) => job.bullets)
      .filter(isAchievement)
      .slice(0, 12),
  };
}

/** What the search may use of the background: no names, no dates. */
export function readBackground(text: string): { industries: string[]; leadership: boolean } {
  const leads =
    /\b(?:led|managed|mentored|supervised|headed)\b[^.\n]{0,40}\b(?:team|people|testers|engineers|staff|nurses|colleagues)\b/i;
  return { industries: industriesOf(text), leadership: mentionsLeadership(text) || leads.test(text) };
}
