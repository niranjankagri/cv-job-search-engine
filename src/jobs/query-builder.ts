/**
 * Profile -> search phrases for the boards that have keyword search.
 *
 * Short phrases find more postings (the scorer filters afterwards), so titles lose their level words and filler:
 * "Senior QA Automation Engineer" -> "QA Automation Engineer" and its shorter form "QA Engineer". Core skills
 * fill up the list for people whose titles are rare words.
 */
import { isSoftSkill } from '../knowledge';
import type { Profile } from '../model/types';
import type { SearchQuery } from './sources/source';

const LEVEL = /\b(senior|sr\.?|junior|jr\.?|lead|principal|staff|head of|chief|mid[- ]level|intern|trainee)\b/gi;

export function rolePhrase(title: string): string {
  return title
    .replace(/\(.*?\)/g, ' ')
    .replace(LEVEL, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "QA Automation Engineer" -> "QA Engineer": first and last word, when a title has three or more words. */
export function shortPhrase(phrase: string): string | undefined {
  const words = phrase.split(' ');
  return words.length >= 3 ? `${words[0]} ${words[words.length - 1]}` : undefined;
}

export function buildQuery(profile: Profile, maxTerms = 4): SearchQuery {
  const terms: string[] = [];
  const add = (term: string | undefined) => {
    const t = term?.trim();
    if (t && t.length >= 2 && !terms.some((x) => x.toLowerCase() === t.toLowerCase())) terms.push(t);
  };
  const phrases = profile.titles.slice(0, 2).map(rolePhrase);
  for (const phrase of phrases) add(shortPhrase(phrase) ?? phrase);
  for (const phrase of phrases) add(phrase);
  for (const skill of profile.skills.filter((s) => s.core && !isSoftSkill(s.name)).slice(0, 2)) add(skill.name);
  if (terms.length === 0) add(rolePhrase(profile.headline));
  return { terms: terms.slice(0, maxTerms) };
}
