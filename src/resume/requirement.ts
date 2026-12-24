/**
 * What a job asks for, and how much of it a resume shows.
 *
 * The match is measured on the resume's own text, not on the profile: editing the resume changes it at once, and it
 * answers the question a recruiter (or their software) asks: "is it on the page?"
 */
import { isSoftSkill, skillMatcher, titleMatcher } from '../knowledge';
import { TermMatcher } from '../knowledge/term-matcher';
import { checkUnits, type UnitResult } from '../match/coverage';
import { hardUnits, requiredYears } from '../match/job-features';
import { readRequirements, type Necessity, type RequirementUnit } from '../match/requirements';
import type { Profile } from '../model/types';
import { resumeToText, type Resume } from './resume';

/** The job a resume is written for: a posting from the results, or a description the user pasted. */
export interface JobTarget {
  readonly title: string;
  readonly company: string;
  readonly text: string;
}

/**
 * The job title of a pasted description: a "Job title: ..." line, or one of the first lines when it holds a known
 * title and is short enough to be one. Undefined when neither is there.
 */
export function guessTitle(text: string): string | undefined {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/^[\s#*•-]+|[\s*]+$/g, ''))
    .filter(Boolean);
  for (const line of lines.slice(0, 15)) {
    const named = /^(?:job title|title|position|role|stellenbezeichnung)\s*[:–-]\s*(.{3,80})$/i.exec(line);
    if (named?.[1]) return named[1].trim();
  }
  return lines.slice(0, 5).find((l) => l.length <= 80 && !/[.!?:]$/.test(l) && titleMatcher().find(l).length > 0);
}

export interface AskedSkill {
  /** Dictionary name, which groups wordings ("CRM" for Salesforce). Used to compare. */
  readonly name: string;
  /** The job's own word for it. Used to show. */
  readonly label: string;
}

export interface Requirement {
  /** Skills the job names, in its order: dictionary skills, then the profile's own unlisted ones. */
  readonly skills: readonly AskedSkill[];
  readonly years?: number;
  /** How much the job needs each skill, by name. Skills it says are not needed are not in `skills` at all. */
  readonly necessity: Readonly<Record<string, Necessity>>;
  /** The same skills as the job means them: "Java or Ruby" is one requirement. Read by the same reader as the score. */
  readonly units: readonly RequirementUnit[];
}

/**
 * Skills of `text` with the words the text uses for them, in order of appearance, without soft skills.
 * `extra` are skills the dictionary does not know.
 */
export function skillWordings(text: string, extra: readonly string[] = []): Map<string, string[]> {
  const found = new Map([...skillMatcher().wordings(text)].filter(([name]) => !isSoftSkill(name)));
  if (extra.length) {
    for (const [name, words] of new TermMatcher(extra.map((e) => ({ name: e }))).wordings(text)) {
      if (!found.has(name)) found.set(name, words);
    }
  }
  return found;
}

/** Profile skills that are not in the dictionary. */
export const customSkills = (profile: Profile): string[] =>
  profile.skills.map((s) => s.name).filter((name) => !skillMatcher().canonicalName(name));

/** The posting's words for a skill, but "TypeScript" for its "typescript"; phrases such as "test automation" stay. */
const labelOf = (name: string, word = name): string =>
  !word.includes(' ') && word.toLowerCase() === name.toLowerCase() ? name : word;

export function readRequirement(target: JobTarget, profile: Profile): Requirement {
  const years = requiredYears(target.text);
  const found = skillWordings(`${target.title}\n${target.text}`, customSkills(profile));
  const read = readRequirements(target.title, [], target.text);
  const necessity = Object.fromEntries(read.skills.map((r) => [r.name, r.necessity] as const));
  const skills = [...found]
    .filter(([name]) => necessity[name] !== 'unnecessary')
    .map(([name, words]) => ({ name, label: labelOf(name, words[0]) }));
  const units = hardUnits(read.units);
  const known = new Set(units.flatMap((unit) => unit.skills));
  const custom = skills
    .filter(({ name }) => !known.has(name))
    .map(({ name }) => ({ skills: [name], needed: 1, open: false, necessity: 'mentioned' as const, evidence: '' }));
  return {
    necessity,
    skills,
    units: [...units, ...custom],
    ...(years ? { years } : {}),
  };
}

export interface MatchedSkill extends AskedSkill {
  /**
   * Set when the resume has this skill in other words than the job's ("HubSpot" where the job says "Marketo").
   * The user should check these: another word for the same thing, or a different tool of the same kind?
   */
  readonly yourWord?: string;
}

export interface MatchReport {
  /** Asked for, and shown in the experience or projects: the strongest evidence. */
  readonly proven: readonly MatchedSkill[];
  /** Asked for and on the resume, but no job or project mentions it. */
  readonly listedOnly: readonly MatchedSkill[];
  /** Asked for and not on the resume. Not here: alternatives to a skill that is on it. */
  readonly missing: readonly AskedSkill[];
  /** Every requirement and whether the resume meets it. */
  readonly requirements: readonly UnitResult[];
}

/** The job's own words for a skill. */
export const labelIn = (requirement: Requirement): ((name: string) => string) => {
  const labels = new Map(requirement.skills.map((s) => [s.name, s.label]));
  return (name) => labels.get(name) ?? name;
};

export function matchReport(requirement: Requirement, resume: Resume): MatchReport {
  const extra = requirement.skills.map((s) => s.name).filter((name) => !skillMatcher().canonicalName(name));
  const evidence = resume.sections.filter((s) => s.kind === 'experience' || s.kind === 'projects');
  const proven = skillWordings(evidence.flatMap((s) => s.lines.map((l) => l.text)).join('\n'), extra);
  const shown = skillWordings(resumeToText(resume), extra);
  const describe = (skill: AskedSkill): MatchedSkill => {
    const words = shown.get(skill.name) ?? [];
    const same = words.some((word) => word.toLowerCase() === skill.label.toLowerCase());
    return same || !words[0] ? skill : { ...skill, yourWord: words[0] };
  };
  const requirements = checkUnits(requirement.units, (name) => shown.has(name));
  const settled = new Set(requirements.filter((r) => r.met).flatMap((r) => r.unit.skills));
  const lacking = new Set(requirements.filter((r) => !r.met).flatMap((r) => r.unit.skills));
  return {
    requirements,
    proven: requirement.skills.filter((s) => proven.has(s.name)).map(describe),
    listedOnly: requirement.skills.filter((s) => shown.has(s.name) && !proven.has(s.name)).map(describe),
    missing: requirement.skills.filter((s) => !shown.has(s.name) && (lacking.has(s.name) || !settled.has(s.name))),
  };
}
