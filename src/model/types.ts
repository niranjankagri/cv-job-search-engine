/**
 * The data the whole app passes around. Kept as plain, JSON-safe objects so a profile and saved jobs can go into
 * localStorage as they are.
 */
import type { LanguageLevel } from '../knowledge/languages';
import type { Level } from '../knowledge/titles';

/** Where a skill in the profile came from: shown in the profile editor so the user knows what to check. */
export type SkillSource = 'dictionary' | 'cv-skills-section' | 'user';

export interface ProfileSkill {
  readonly name: string;
  /** Core skills (named more than once, or in the CV's skills section or headline) count more in the match. */
  readonly core: boolean;
  readonly source: SkillSource;
}

export interface ProfileLanguage {
  readonly name: string;
  /** Undefined when the CV names the language without a level. */
  readonly level?: LanguageLevel;
}

export interface WorkPreference {
  readonly remote: boolean;
  readonly onsite: boolean;
  /** Open to on-site jobs in other countries. */
  readonly relocate: boolean;
}

/** What the engine knows about the person: built from the CV, then edited by the user. */
export interface Profile {
  readonly name?: string;
  readonly headline: string;
  /** Job titles, most relevant first (the headline's title, then the most recent jobs). */
  readonly titles: readonly string[];
  readonly skills: readonly ProfileSkill[];
  readonly yearsOfExperience: number;
  readonly level: Level;
  readonly languages: readonly ProfileLanguage[];
  readonly city?: string;
  /** ISO 3166 alpha-2 code, e.g. "DE". */
  readonly countryCode?: string;
  readonly preference: WorkPreference;
  /** Postings that contain any of these words are hidden (e.g. "unpaid", "commission only"). */
  readonly excludeWords: readonly string[];
}

export type SourceId = 'remotive' | 'remoteok' | 'jobicy' | 'remotejobs' | 'arbeitnow' | 'arbeitnow-uk' | 'platsbanken';

/** One posting, the same shape whichever job board it came from. */
export interface Job {
  /** Source plus the board's own id: stable across searches, so saved jobs can be recognised. */
  readonly id: string;
  readonly source: SourceId;
  readonly title: string;
  readonly company: string;
  /** Link to the original posting: every "apply" goes there (the boards' terms ask for this). */
  readonly url: string;
  /** Location as the board writes it ("Berlin", "USA only", "Worldwide"). */
  readonly location: string;
  readonly remote: boolean;
  /** Plain text, tags and HTML removed. */
  readonly description: string;
  readonly tags: readonly string[];
  /** ISO date-time, or undefined when the board does not say. */
  readonly postedAt?: string;
  readonly salary?: string;
  readonly jobType?: string;
  /** Country the board is about when the location does not say (Arbeitnow lists jobs in Germany). */
  readonly countryHint?: string;
}

/** One line of the explanation under a job: why it scored as it did. */
export interface Reason {
  readonly kind: 'plus' | 'minus' | 'warning' | 'info';
  readonly text: string;
}

/** The result of one scoring rule. */
export interface RuleResult {
  readonly rule: string;
  readonly points: number;
  readonly max: number;
  readonly reasons: readonly Reason[];
  /** The person cannot take this job (e.g. remote for US residents only, and they live in India). */
  readonly blocked?: boolean;
  /** The posting contains a word the person excluded: it is not shown at all. */
  readonly excluded?: boolean;
}

export type Verdict = 'strong' | 'good' | 'partial' | 'weak';

export interface ScoredJob {
  readonly job: Job;
  /** 0-100. */
  readonly score: number;
  readonly verdict: Verdict;
  readonly blocked: boolean;
  readonly excluded: boolean;
  readonly matchedSkills: readonly string[];
  readonly missingSkills: readonly string[];
  readonly reasons: readonly Reason[];
  readonly breakdown: readonly RuleResult[];
}
