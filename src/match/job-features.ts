/**
 * What a posting asks for, read once per posting: skills, level, years, languages, the language it is written
 * in, and where it is. The scorer compares these with the profile; when the user edits the profile only the
 * comparison runs again.
 */
import { isSoftSkill, languageMatcher, skillMatcher } from '../knowledge';
import { levelOfTitle, type Level } from '../knowledge/titles';
import type { Job } from '../model/types';
import { parsePlace, placeOfTitle, type Place } from './place';

export interface LanguageDemand {
  readonly name: string;
  /** Required ("fluent German"), as opposed to a plus ("French is a plus"). */
  readonly required: boolean;
}

export interface JobFeatures {
  /** Dictionary skills the posting names, without soft skills. */
  readonly hardSkills: readonly string[];
  readonly softSkills: readonly string[];
  readonly level?: Level;
  /** "5+ years of experience" -> 5. */
  readonly requiredYears?: number;
  readonly languages: readonly LanguageDemand[];
  /** Language the posting is written in, when it is clearly not English ("German"). */
  readonly writtenIn?: string;
  readonly place: Place;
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

/** Languages the posting names next to a requirement word ("fluent German", "Deutsch (C1)"). */
export function languageDemands(text: string): LanguageDemand[] {
  const demands = new Map<string, LanguageDemand>();
  for (const sentence of text.split(/(?<=[.!?•\n])\s+|\n/)) {
    for (const hit of languageMatcher().find(sentence)) {
      const optional = OPTIONAL.test(sentence);
      if (!optional && !REQUIRED.test(sentence)) continue;
      const required = !optional;
      const existing = demands.get(hit.name);
      if (!existing || (required && !existing.required)) demands.set(hit.name, { name: hit.name, required });
    }
  }
  return [...demands.values()];
}

const YEARS =
  /(\d{1,2})\s*\+?\s*(?:-|–|to)?\s*(?:\d{1,2}\s*)?\+?\s*(?:years?|yrs?|jahre?n?)\b[^.\n]{0,60}?\b(experience|erfahrung|berufserfahrung|in a similar role|of professional)/i;
const YEARS_BEFORE = /(?:experience|erfahrung)[^.\n]{0,30}?\b(\d{1,2})\s*\+?\s*(?:years?|yrs?|jahre)/i;

export function requiredYears(text: string): number | undefined {
  const match = YEARS.exec(text) ?? YEARS_BEFORE.exec(text);
  const years = match?.[1] ? Number(match[1]) : undefined;
  return years !== undefined && years >= 1 && years <= 20 ? years : undefined;
}

const cache = new Map<string, JobFeatures>();

export function jobFeatures(job: Job): JobFeatures {
  const cached = cache.get(job.id);
  if (cached) return cached;
  const text = [job.title, job.tags.join(', '), job.description].join('\n');
  const skills = skillMatcher()
    .find(text)
    .map((hit) => hit.name);
  const stated = parsePlace(job.location);
  // "Remote" or "Anywhere" says less than a title that names the place.
  const place = (job.remote && (stated.unknown || stated.anywhere) && placeOfTitle(job.title)) || stated;
  const years = requiredYears(job.description);
  const level = levelOfTitle(job.title);
  const writtenIn = writtenLanguage(job.description);
  const features: JobFeatures = {
    hardSkills: skills.filter((name) => !isSoftSkill(name)),
    softSkills: skills.filter(isSoftSkill),
    languages: languageDemands(job.description),
    place,
    text,
    ...(level ? { level } : {}),
    ...(years ? { requiredYears: years } : {}),
    ...(writtenIn ? { writtenIn } : {}),
  };
  if (cache.size > 5000) cache.clear();
  cache.set(job.id, features);
  return features;
}
