/**
 * A scoring rule looks at one aspect of a job (skills, title, level, place, language, age) and gives points plus
 * the reasons for them. The scorer adds the rules up; each rule can be tested on its own.
 */
import { skillMatcher } from '../../knowledge';
import { relation, roleFamily, type RoleFamily } from '../../knowledge/role-families';
import { TermMatcher } from '../../knowledge/term-matcher';
import type { Job, Profile, RuleResult } from '../../model/types';
import type { JobFeatures } from '../job-features';
import type { ScoreLimits } from '../limits';

/** Profile data prepared once per scoring run (not once per job). */
export interface ProfileIndex {
  readonly profile: Profile;
  /** Lower-case names of all profile skills. */
  readonly skillNames: ReadonlySet<string>;
  /** Skills the person's titles name but the profile does not list: neither matched nor missing. */
  readonly impliedNames: ReadonlySet<string>;
  readonly coreNames: ReadonlySet<string>;
  /** Matcher for skills the dictionary does not know (from the CV's skills section or typed by the user). */
  readonly customSkills: TermMatcher | null;
  /** Profession of each of the first five titles, where it is clear. */
  readonly families: ReadonlyMap<string, RoleFamily | undefined>;
}

export interface RuleContext {
  readonly job: Job;
  readonly features: JobFeatures;
  readonly index: ProfileIndex;
  readonly now: Date;
  /** Highest scores for serious mismatches; the usual ones when left out. */
  readonly limits?: ScoreLimits;
}

export interface ScoringRule {
  readonly name: string;
  readonly max: number;
  evaluate(context: RuleContext): RuleResult;
}

export function indexProfile(profile: Profile, isKnown: (name: string) => boolean): ProfileIndex {
  const custom = profile.skills.filter((skill) => !isKnown(skill.name));
  // A bare "Automation Engineer" is understood through the person's other titles and skills.
  const text = [profile.headline, ...profile.titles, ...profile.skills.map((skill) => skill.name)].join(', ');
  // A QA Engineer knows quality assurance, whether or not the CV lists it as a skill.
  const fromTitles = skillMatcher().find([profile.headline, ...profile.titles].join('\n'));
  const skillNames = new Set(profile.skills.map((skill) => skill.name.toLowerCase()));
  return {
    profile,
    families: new Map(profile.titles.slice(0, 5).map((title) => [title, roleFamily(title, text)])),
    skillNames,
    impliedNames: new Set(fromTitles.map((hit) => hit.name.toLowerCase()).filter((name) => !skillNames.has(name))),
    coreNames: new Set(profile.skills.filter((skill) => skill.core).map((skill) => skill.name.toLowerCase())),
    customSkills: custom.length > 0 ? new TermMatcher(custom.map((skill) => ({ name: skill.name }))) : null,
  };
}

/** The job is in one of the person's own professions. */
export const sameProfession = ({ families }: ProfileIndex, { family }: JobFeatures): boolean =>
  [...families.values()].some((own) => relation(own, family) === 'same');

/** "Java, Selenium, SQL and 4 more". */
export function listOf(items: readonly string[], max = 5): string {
  if (items.length <= max) return items.join(', ');
  return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}
