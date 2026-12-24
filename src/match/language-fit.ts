/** Does the person speak a language well enough for a job? One answer for the score and for the eligibility. */
import { levelRank, type LanguageLevel } from '../knowledge/languages';
import type { Profile } from '../model/types';
import type { JobFeatures } from './job-features';

/**
 * "Well enough" is the level the posting names, otherwise B2. A language listed without a level counts as enough (the
 * CV did not say). English is assumed for everyone: the app reads English CVs and most postings are in English.
 */
export function speaks(profile: Profile, name: string, level: LanguageLevel = 'B2'): boolean {
  if (name === 'English') return true;
  const language = profile.languages.find((l) => l.name === name);
  return !!language && (!language.level || levelRank(language.level) >= levelRank(level));
}

export interface LanguageGap {
  readonly name: string;
  readonly text: string;
}

/** Languages a job needs and the person does not show, with the words for it. */
export function languageGaps({ writtenIn, languages }: JobFeatures, profile: Profile): LanguageGap[] {
  const demands = languages.filter((l) => l.required && l.name !== writtenIn && !speaks(profile, l.name, l.level));
  return [
    ...(writtenIn && !speaks(profile, writtenIn)
      ? [{ name: writtenIn, text: `The posting is written in ${writtenIn}` }]
      : []),
    ...demands.map(({ name, level }) => ({ name, text: `Asks for ${name}, not at ${level ?? 'B2'}+ in your profile` })),
  ];
}
