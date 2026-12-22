/**
 * A scoring rule looks at one aspect of a job (skills, title, level, place, language, age) and gives points plus
 * the reasons for them. The scorer adds the rules up; each rule can be tested on its own.
 */
import { TermMatcher } from '../../knowledge/term-matcher';
import type { Job, Profile, RuleResult } from '../../model/types';
import type { JobFeatures } from '../job-features';

/** Profile data prepared once per scoring run (not once per job). */
export interface ProfileIndex {
  readonly profile: Profile;
  /** Lower-case names of all profile skills. */
  readonly skillNames: ReadonlySet<string>;
  readonly coreNames: ReadonlySet<string>;
  /** Matcher for skills the dictionary does not know (from the CV's skills section or typed by the user). */
  readonly customSkills: TermMatcher | null;
}

export interface RuleContext {
  readonly job: Job;
  readonly features: JobFeatures;
  readonly index: ProfileIndex;
  readonly now: Date;
}

export interface ScoringRule {
  readonly name: string;
  readonly max: number;
  evaluate(context: RuleContext): RuleResult;
}

export function indexProfile(profile: Profile, isKnown: (name: string) => boolean): ProfileIndex {
  const custom = profile.skills.filter((skill) => !isKnown(skill.name));
  return {
    profile,
    skillNames: new Set(profile.skills.map((skill) => skill.name.toLowerCase())),
    coreNames: new Set(profile.skills.filter((skill) => skill.core).map((skill) => skill.name.toLowerCase())),
    customSkills: custom.length > 0 ? new TermMatcher(custom.map((skill) => ({ name: skill.name }))) : null,
  };
}

/** "Java, Selenium, SQL and 4 more". */
export function listOf(items: readonly string[], max = 5): string {
  if (items.length <= max) return items.join(', ');
  return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}
