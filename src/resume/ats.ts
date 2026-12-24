/**
 * How well a resume is likely to get through an applicant tracking system for one job.
 *
 * No two systems work alike and none publishes its rules, so this is an estimate from what they are known to look at:
 * the job's keywords, standard headings, contact details, readable dates and text. It is no promise of being
 * shortlisted, and the page says so. A category that cannot be judged (no job, no dates) is left out of the total.
 */
import { findIntervals, hasDateRange } from '../cv/experience-dates';
import { isAchievement } from '../cv/cv-details';
import { headingKind } from '../cv/sections';
import { titleSimilarity } from '../match/rules/title-rule';
import { unitLabel, type UnitResult } from '../match/coverage';
import type { Necessity } from '../match/requirements';
import { labelIn, matchReport, type JobTarget, type Requirement } from './requirement';
import { repeatedLines } from './similar-lines';
import { skillOverview, type SkillOverview } from './skill-overview';
import { filledSections, resumeToText, type Resume } from './resume';

export interface AtsCategory {
  readonly id: string;
  readonly label: string;
  /** 0-1. */
  readonly score: number;
  readonly weight: number;
  readonly good: readonly string[];
  readonly improve: readonly string[];
}

export interface AtsReport {
  /** 0-100. */
  readonly score: number;
  readonly categories: readonly AtsCategory[];
  readonly skills: SkillOverview;
  readonly missingMandatory: readonly string[];
  readonly missingKeywords: readonly string[];
  readonly provenSkills: readonly string[];
  readonly onlyListed: readonly string[];
}

type Findings = Omit<AtsCategory, 'id' | 'label' | 'weight'>;

const share = (have: number, total: number): number => (total === 0 ? 1 : have / total);
const names = (items: readonly string[], max = 6): string =>
  items.slice(0, max).join(', ') + (items.length > max ? ` and ${items.length - max} more` : '');
const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

/** Text of the lines that describe work. */
const workLines = (resume: Resume) =>
  filledSections(resume)
    .filter((s) => s.kind === 'experience' || s.kind === 'projects')
    .flatMap((s) => s.lines);

function keywords(
  asked: readonly UnitResult[],
  label: (result: UnitResult) => string,
  kind: string,
): Findings | undefined {
  if (asked.length === 0) return undefined;
  const missing = asked.filter((r) => !r.met).map(label);
  return {
    score: share(asked.length - missing.length, asked.length),
    good:
      missing.length < asked.length
        ? [`${asked.length - missing.length} of ${asked.length} ${kind} skills are named`]
        : [],
    improve: missing.length ? [`Not named: ${names(missing)}. Add one only if you really have it.`] : [],
  };
}

function headings(resume: Resume): Findings {
  const kinds = filledSections(resume).map((s) => s.kind);
  const needed = [
    ['summary', 'Summary'],
    ['experience', 'Experience'],
    ['skills', 'Skills'],
    ['education', 'Education'],
  ] as const;
  const missing = needed.filter(([kind]) => !kinds.includes(kind)).map(([, label]) => label);
  const odd = filledSections(resume)
    .filter((s) => s.kind !== 'other' && headingKind(s.heading) === undefined)
    .map((s) => s.heading);
  return {
    score: Math.max(0, share(needed.length - missing.length, needed.length) - odd.length * 0.15),
    good: missing.length === 0 ? ['All the usual sections are there'] : [],
    improve: [
      ...(missing.length ? [`No section for ${names(missing)}`] : []),
      ...(odd.length ? [`Unusual headings may not be recognised: ${names(odd)}`] : []),
    ],
  };
}

function contact(resume: Resume): Findings {
  const text = [resume.name, ...resume.contact].join('\n');
  const checks: ReadonlyArray<[string, boolean]> = [
    ['your name', resume.name.trim() !== ''],
    ['an e-mail address', /[\w.+-]+@[\w-]+\.\w/.test(text)],
    ['a phone number', /\+?\d[\d\s()/.-]{7,}\d/.test(text)],
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([label]) => label);
  return {
    score: share(checks.length - missing.length, checks.length),
    good: missing.length === 0 ? ['Name, e-mail and phone are there'] : [],
    improve: missing.length ? [`Add ${names(missing)}`] : [],
  };
}

function dates(resume: Resume, now: Date): Findings | undefined {
  const lines = workLines(resume).filter((line) => line.kind === 'entry' || line.kind === 'detail');
  const dated = lines.filter((line) => hasDateRange(line.text));
  if (lines.length === 0) return undefined;
  if (dated.length === 0) return { score: 0, good: [], improve: ['No job shows from when to when'] };
  const styles = new Set(
    dated.map(({ text }) =>
      /\p{L}{3,}\.?\s+\d{4}/u.test(text) ? 'month name' : /\d{1,2}[/.]\d{4}/.test(text) ? 'number' : 'year',
    ),
  );
  const unreadable = dated.filter((line) => findIntervals(line.text, now).length === 0);
  return {
    score: 1 - (styles.size > 1 ? 0.3 : 0) - Math.min(0.7, unreadable.length * 0.35),
    good: styles.size === 1 && unreadable.length === 0 ? ['Dates are written in one way'] : [],
    improve: [
      ...(styles.size > 1 ? ['Dates are written in different ways: choose one, such as "Mar 2021 - Present"'] : []),
      ...(unreadable.length
        ? [
            `A period ends before it starts: ${names(
              unreadable.map((l) => l.text),
              2,
            )}`,
          ]
        : []),
    ],
  };
}

/** Says what the job was, not what the person did. */
const WEAK_START =
  /^(?:responsible for|duties include|tasked with|worked on|involved in|helped (?:with|to)|assisted)\b/i;
const shortLine = (text: string): string => `"${text.length > 45 ? `${text.slice(0, 42).trimEnd()}...` : text}"`;

function achievements(resume: Resume): Findings | undefined {
  const bullets = workLines(resume).filter((line) => line.kind === 'bullet');
  if (bullets.length === 0) return undefined;
  const results = bullets.filter((line) => isAchievement(line.text)).length;
  const wanted = Math.max(1, Math.round(bullets.length / 3));
  const weak = bullets.map((line) => line.text).filter((text) => WEAK_START.test(text));
  return {
    score: Math.min(1, results / wanted),
    good: results ? [`${plural(results, 'bullet')} state${results === 1 ? 's' : ''} a result in numbers`] : [],
    improve: [
      ...(results < wanted ? ['Say what your work achieved, with a number you can stand behind'] : []),
      ...(weak.length
        ? [`Start with what you did ("Built", "Tested", "Led"), not with: ${names(weak.map(shortLine), 2)}`]
        : []),
    ],
  };
}

function duplicates(resume: Resume): Findings {
  const bullets = filledSections(resume).flatMap((s) => s.lines.filter((l) => l.kind === 'bullet').map((l) => l.text));
  const twice = repeatedLines(bullets);
  return {
    score: twice.length === 0 ? 1 : Math.max(0, 1 - twice.length * 0.34),
    good: twice.length === 0 ? ['Nothing is said twice'] : [],
    improve: twice.length ? [`Said twice: ${names(twice, 2)}`] : [],
  };
}

/** More often than this, the same skill in one resume reads as keyword stuffing, to people and to software. */
const OFTEN = 8;

function readability(resume: Resume, { skills }: Requirement): Findings {
  const lines = filledSections(resume).flatMap((s) => s.lines);
  const long = lines.filter((line) => line.kind === 'bullet' && line.text.length > 220).length;
  const count = resumeToText(resume).split(/\s+/).length;
  const text = resumeToText(resume).toLowerCase();
  const stuffed = skills.map((s) => s.label).filter((label) => text.split(label.toLowerCase()).length - 1 > OFTEN);
  const symbols = /[\u2190-\u2BFF\u{1F300}-\u{1FAFF}\uE000-\uF8FF\t]/u.test(resumeToText(resume));
  const improve = [
    ...(long ? [`${plural(long, 'bullet is', 'bullets are')} longer than two lines`] : []),
    ...(count > 1100 ? [`About ${count} words: aim for two pages (up to about 1,000)`] : []),
    ...(count < 120 ? ['Very short: a reader learns little about your work'] : []),
    ...(stuffed.length ? [`Named very often, which looks like keyword stuffing: ${names(stuffed)}`] : []),
    ...(symbols ? ['Icons or special symbols may turn into unreadable characters'] : []),
  ];
  return {
    score: Math.max(0, 1 - improve.length * 0.3),
    good: improve.length ? [] : ['Short lines and plain text'],
    improve,
  };
}

export function atsReport(resume: Resume, requirement: Requirement, target: JobTarget, now: Date): AtsReport {
  const match = matchReport(requirement, resume);
  const word = labelIn(requirement);
  const label = ({ unit }: UnitResult) => unitLabel(unit, word);
  const shown = new Set([...match.proven, ...match.listedOnly].map((s) => s.label));
  const by = (...necessity: Necessity[]) => match.requirements.filter((r) => necessity.includes(r.unit.necessity));
  // A posting that never says "required" still has its keywords.
  const saysRequired = by('mandatory').length > 0;
  const mandatory = saysRequired ? by('mandatory') : by('mentioned');
  const others = saysRequired ? by('mentioned', 'preferred') : by('preferred');
  const proven = match.proven.map((s) => s.label);

  const role = (): Findings | undefined => {
    if (!target.title.trim()) return undefined;
    const similarity = titleSimilarity(resume.headline, target.title);
    return {
      score: similarity,
      good: similarity >= 0.6 ? [`Your headline fits "${target.title}"`] : [],
      improve:
        similarity < 0.6
          ? [`Your headline does not name the role "${target.title}". Use one of your own titles that comes close.`]
          : [],
    };
  };
  const relevance = (): Findings | undefined => {
    if (shown.size === 0) return undefined;
    const listed = match.listedOnly.map((s) => s.label);
    return {
      score: share(proven.length, shown.size),
      good: proven.length ? [`Shown at work: ${names(proven)}`] : [],
      improve: listed.length ? [`Only listed, in no job: ${names(listed)}`] : [],
    };
  };

  const all: ReadonlyArray<[id: string, label: string, weight: number, findings: Findings | undefined]> = [
    [
      'mandatory',
      saysRequired ? 'Required keywords' : 'Keywords of the job',
      30,
      keywords(mandatory, label, saysRequired ? 'required' : 'named'),
    ],
    ['preferred', 'Other keywords', 10, keywords(others, label, 'other')],
    ['role', 'Role in the headline', 10, role()],
    ['experience', 'Skills shown in your work', 15, relevance()],
    ['headings', 'Sections and headings', 10, headings(resume)],
    ['contact', 'Contact details', 5, contact(resume)],
    ['dates', 'Dates', 5, dates(resume, now)],
    ['achievements', 'Results', 5, achievements(resume)],
    ['duplicates', 'Repetition', 5, duplicates(resume)],
    ['readability', 'Readability', 5, readability(resume, requirement)],
  ];
  const categories = all.flatMap(([id, name, weight, findings]): AtsCategory[] =>
    findings ? [{ id, label: name, weight, ...findings }] : [],
  );
  const total = categories.reduce((sum, c) => sum + c.weight, 0);
  return {
    score: total ? Math.round((100 * categories.reduce((sum, c) => sum + c.score * c.weight, 0)) / total) : 0,
    categories,
    skills: skillOverview(requirement, resume),
    missingMandatory: by('mandatory')
      .filter((r) => !r.met)
      .map(label),
    missingKeywords: match.missing.map((s) => s.label),
    provenSkills: proven,
    onlyListed: match.listedOnly.map((s) => s.label),
  };
}
