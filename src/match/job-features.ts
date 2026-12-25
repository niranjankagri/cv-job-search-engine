/**
 * What a posting asks for, read once per posting: skills, level, years, languages, the language it is written
 * in, and where it is. The scorer compares these with the profile; when the user edits the profile only the
 * comparison runs again.
 */
import { isSoftSkill, languageMatcher } from '../knowledge';
import { industriesOf } from '../knowledge/industries';
import type { LanguageLevel } from '../knowledge/languages';
import { roleFamily, type RoleFamily } from '../knowledge/role-families';
import { levelOfTitle, type Level } from '../knowledge/titles';
import type { Job } from '../model/types';
import { arrangementOf, type Arrangement } from './arrangement';
import { readDuties } from './duties';
import { employmentTypes, type EmploymentType } from './employment';
import { levelOfText, readExperience, type ExperienceDemand } from './experience';
import { parsePlace, placeOfTitle, type Place } from './place';
import { readRequirements, type RequirementUnit, type SkillRequirement } from './requirements';
import { parseSalary, type Salary } from './salary';
import {
  readHiringLimit,
  readStatements,
  type HiringLimit,
  type LicenceDemand,
  type Statement,
  type WorkRight,
} from './statements';
import { timeZoneDemand, type TimeZoneDemand } from './time-zones';

export interface LanguageDemand {
  readonly name: string;
  /** Required ("fluent German"), as opposed to a plus ("French is a plus"). */
  readonly required: boolean;
  /** Set when the posting names a CEFR level ("German B2"). */
  readonly level?: LanguageLevel;
}

export interface JobFeatures {
  /** Dictionary skills the posting wants, without soft skills and without the ones it says are not needed. */
  readonly hardSkills: readonly string[];
  readonly softSkills: readonly string[];
  /** The hard skills again, with how much each is needed and the sentence that says so; also the unnecessary ones. */
  readonly requirements: readonly SkillRequirement[];
  /** What the posting asks for as it means it: "Java or Ruby" is one requirement. */
  readonly units: readonly RequirementUnit[];
  readonly arrangement: Arrangement;
  readonly visa: Statement;
  readonly relocation: Statement;
  readonly workRight?: WorkRight;
  /** A professional licence of one country. */
  readonly licence?: LicenceDemand;
  readonly salary?: Salary;
  readonly employment: readonly EmploymentType[];
  readonly industries: readonly string[];
  /** The kind of profession, when the posting makes it clear. */
  readonly family?: RoleFamily;
  readonly asksLeadership: boolean;
  /** What the person will do, from a part of its own in the posting. */
  readonly duties: readonly string[];
  readonly timeZone?: TimeZoneDemand;
  /** From the title, or else from what the text says about the job. */
  readonly level?: Level;
  /** Years at least and at most, and whether the job is meant for beginners. */
  readonly experience?: ExperienceDemand;
  /** "5+ years of experience" -> 5. */
  readonly requiredYears?: number;
  readonly languages: readonly LanguageDemand[];
  /** Language the posting is written in, when it is clearly not English ("German"). */
  readonly writtenIn?: string;
  /** Where the job is; for a remote job, who may do it. */
  readonly place: Place;
  /** What the text says about where people must live (remote jobs). */
  readonly hiringLimit?: HiringLimit;
  /** Title, tags and description in one string, for skills the dictionary does not know. */
  readonly text: string;
}

const STOPWORDS: Readonly<Record<string, readonly string[]>> = {
  English: ['the', 'and', 'with', 'for', 'you', 'our', 'are', 'will', 'your', 'have'],
  German: ['und', 'der', 'die', 'das', 'mit', 'für', 'wir', 'sie', 'ist', 'nicht', 'eine', 'auf', 'bei', 'oder'],
  French: ['et', 'les', 'des', 'avec', 'pour', 'nous', 'vous', 'est', 'une', 'dans', 'sur'],
  Spanish: ['y', 'los', 'las', 'con', 'para', 'nosotros', 'es', 'una', 'del', 'por', 'tu'],
  Dutch: ['en', 'het', 'een', 'met', 'voor', 'wij', 'jij', 'je', 'zijn', 'van', 'bij'],
  // Words Danish and Norwegian do not share, so those are not taken for Swedish.
  Swedish: ['och', 'att', 'är', 'för', 'inte', 'ett', 'eller', 'från', 'också', 'du'],
};

/** Language of a text by stop-word counts; undefined for English or when the text is too short to tell. */
export function writtenLanguage(text: string): string | undefined {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < 40) return undefined;
  const counts = Object.entries(STOPWORDS).map(([language, list]) => {
    const set = new Set(list);
    return [language, words.filter((w) => set.has(w)).length] as const;
  });
  counts.sort((a, b) => b[1] - a[1]);
  const [best, second] = counts;
  if (!best || best[0] === 'English') return undefined;
  return best[1] >= 8 && best[1] > (second?.[1] ?? 0) * 1.5 ? best[0] : undefined;
}

const REQUIRED =
  /\b(fluent|fluency|native|proficien\w*|required|must|business|excellent|strong|very good|full professional|working proficiency|[BC][12]|speak\w*|written and spoken|verhandlungssicher|fließend|fliessend|sehr gute?|kenntnisse|courant|bilingual)\b/i;
const OPTIONAL =
  /\b(plus|bonus|advantage|nice to have|nice-to-have|preferred|desirable|beneficial|von vorteil|wünschenswert|ideally)\b/i;

const NOT_NEEDED =
  /\b(?:no|not|kein\w*|nicht)\b[^.\n]{0,40}\b(?:required|needed|necessary|mandatory|essential|a must|erforderlich|notwendig)\b/i;

/** Languages the posting names next to a requirement word ("fluent German", "Deutsch (C1)"). */
export function languageDemands(text: string): LanguageDemand[] {
  const demands = new Map<string, LanguageDemand>();
  const note = (name: string, required: boolean, level?: LanguageLevel) => {
    const existing = demands.get(name);
    if (!existing || (required && !existing.required))
      demands.set(name, { name, required, ...(level ? { level } : {}) });
  };
  for (const sentence of text.split(/(?<=[.!?•\n])\s+|\n/)) {
    const hits = languageMatcher().find(sentence);
    if (hits.length === 0) continue;
    // "Fluent English is required, German is a plus": each part speaks for the languages it names.
    const parts = sentence.split(/[,;]|\bbut\b|\bwhile\b/);
    const split = parts.length > 1 && parts.every((p) => languageMatcher().find(p).length === 1);
    for (const part of split ? parts : [sentence]) {
      const optional = OPTIONAL.test(part);
      if (!optional && (NOT_NEEDED.test(part) || !(REQUIRED.test(part) || (split && REQUIRED.test(sentence)))))
        continue;
      const level = /\b([ABC][12])\b/.exec(part)?.[1] as LanguageLevel | undefined;
      for (const hit of languageMatcher().find(part)) note(hit.name, !optional, level);
    }
  }
  return [...demands.values()];
}

const LEADERSHIP =
  /\b(?:lead|manage|mentor|coach|build|supervise|head)(?:ing)?\s+(?:and \w+ )?(?:a |an |the |our |your )?(?:\w+ ){0,3}(?:team|teams|engineers|testers|people|staff|direct reports)\b|\b(?:people management|team leadership|leadership experience|line management)\b/i;

export const mentionsLeadership = (text: string): boolean => LEADERSHIP.test(text);

/** The years a text asks for at least; undefined for none, and for "0-1 years". */
export const requiredYears = (text: string): number | undefined => readExperience('', text)?.min || undefined;

/** Requirements without soft skills: almost every posting names those, and nobody is told apart by them. */
export const hardUnits = (units: readonly RequirementUnit[]): RequirementUnit[] =>
  units
    .map((unit) => ({ ...unit, skills: unit.skills.filter((name) => !isSoftSkill(name)) }))
    .filter((unit) => unit.skills.length > 0)
    .map((unit) => ({ ...unit, needed: Math.min(unit.needed, unit.skills.length) }));

const cache = new Map<string, { readonly job: Job; readonly features: JobFeatures }>();

export function jobFeatures(job: Job): JobFeatures {
  const cached = cache.get(job.id);
  // A refreshed posting keeps its id but may have another text.
  if (cached && (cached.job === job || JSON.stringify(cached.job) === JSON.stringify(job))) return cached.features;
  const text = [job.title, job.tags.join(', '), job.description].join('\n');
  const { skills: requirements, units } = readRequirements(job.title, job.tags, job.description);
  const skills = requirements.filter((r) => r.necessity !== 'unnecessary').map((r) => r.name);
  const arrangement = arrangementOf(job);
  const salary = parseSalary(job.salary);
  const family = roleFamily(job.title, job.description);
  const timeZone = timeZoneDemand(job.description);
  const stated = parsePlace(job.location);
  const hiringLimit = arrangement.kind === 'remote' ? readHiringLimit(job.description) : undefined;
  // "Remote" or "Anywhere" says less than a title or a sentence that names the place.
  const vague = stated.unknown || (arrangement.kind === 'remote' && stated.anywhere);
  const place = (vague && (placeOfTitle(job.title) ?? hiringLimit?.place)) || stated;
  const experience = readExperience(job.title, job.description);
  const years = experience?.min;
  const level =
    levelOfTitle(job.title) ??
    levelOfText(job.description) ??
    (experience?.audience && (experience.audience === 'intern' ? 'intern' : 'junior'));
  const writtenIn = writtenLanguage(job.description);
  const features: JobFeatures = {
    hardSkills: skills.filter((name) => !isSoftSkill(name)),
    softSkills: skills.filter(isSoftSkill),
    requirements: requirements.filter((r) => !isSoftSkill(r.name)),
    units: hardUnits(units),
    arrangement,
    ...readStatements(job.description),
    employment: employmentTypes(job.jobType, job.title, job.description),
    industries: industriesOf(job.description),
    duties: readDuties(job.description),
    asksLeadership: mentionsLeadership(job.description),
    ...(salary ? { salary } : {}),
    ...(family ? { family } : {}),
    ...(timeZone ? { timeZone } : {}),
    languages: languageDemands(job.description),
    place,
    ...(hiringLimit ? { hiringLimit } : {}),
    text,
    ...(level ? { level } : {}),
    ...(experience ? { experience } : {}),
    ...(years ? { requiredYears: years } : {}),
    ...(writtenIn ? { writtenIn } : {}),
  };
  if (cache.size > 5000) cache.clear();
  cache.set(job.id, { job, features });
  return features;
}
