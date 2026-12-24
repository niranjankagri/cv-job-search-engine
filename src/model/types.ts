/**
 * The data the whole app passes around. Kept as plain, JSON-safe objects so a profile and saved jobs can go into
 * localStorage as they are.
 */
import type { Confidence, ConfidenceField } from '../cv/cv-details';
import type { LanguageLevel } from '../knowledge/languages';
import type { Level } from '../knowledge/titles';
import type { Eligibility } from '../match/eligibility';
import type { ArrangementKind } from '../match/arrangement';
import type { EmploymentType } from '../match/employment';
import type { Indicators } from '../match/indicators';
import type { UnitResult } from '../match/coverage';
import type { JobFeatures } from '../match/job-features';

/** Where a skill in the profile came from: shown in the profile editor so the user knows what to check. */
export type SkillSource = 'dictionary' | 'cv-skills-section' | 'user';

export interface ProfileSkill {
  readonly name: string;
  /** Core skills (named more than once, or in the CV's skills section or headline) count more in the match. */
  readonly core: boolean;
  readonly source: SkillSource;
  /** Used in the current job (true) or only in earlier ones (false); undefined when the CV does not tell. */
  readonly current?: boolean;
}

export interface ProfileLanguage {
  readonly name: string;
  /** Undefined when the CV names the language without a level. */
  readonly level?: LanguageLevel;
}

export interface WorkPreference {
  readonly remote: boolean;
  readonly onsite: boolean;
  /** Open to on-site and hybrid jobs in other countries, whatever `onsite` says about the home country. */
  readonly relocate: boolean;
  /**
   * Everything below was added in version 2 and is optional, so profiles stored by version 1 stay valid. Not set
   * means "no preference".
   */
  readonly hybrid?: boolean;
  /** Remote jobs open to everyone, and remote jobs limited to a place that includes the home country. */
  readonly remoteWorldwide?: boolean;
  readonly remoteFromHome?: boolean;
  /** Where the person wants to go (ISO codes and city names). Empty: anywhere. */
  readonly targetCountries?: readonly string[];
  readonly targetCities?: readonly string[];
  readonly needsVisa?: boolean;
  readonly wantsRelocationHelp?: boolean;
  /** Countries, besides the home country, where the person may already work. */
  readonly authorizedCountries?: readonly string[];
  /** Only jobs that can be done in English. */
  readonly englishOnly?: boolean;
  /** Hours from UTC the person can work in, e.g. { from: 0, to: 3 }. */
  readonly timeZones?: { readonly from: number; readonly to: number };
  readonly employment?: readonly EmploymentType[];
  readonly noticeWeeks?: number;
  readonly salary?: { readonly min: number; readonly currency: string };
  /** Levels the person wants. Not set: their own and the next ones. */
  readonly levels?: readonly Level[];
  /** Also content with jobs below their level, such as entry-level ones. */
  readonly lowerLevels?: boolean;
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
  /** Since version 2. Undefined when the CV gives no hint either way. */
  readonly industries?: readonly string[];
  readonly leadership?: boolean;
  /** Years in jobs of the main profession, when it differs from all years. */
  readonly relevantYears?: number;
  /** How sure the reader is of each part, for the profile editor. A part that the user edited is not listed. */
  readonly confidence?: Partial<Readonly<Record<ConfidenceField, Confidence>>>;
}

/** The job boards that are searched for everyone. */
export type BoardId =
  | 'remotive'
  | 'remoteok'
  | 'jobicy'
  | 'remotejobs'
  | 'weworkremotely'
  | 'arbeitnow'
  | 'arbeitnow-uk'
  | 'platsbanken'
  | 'himalayas'
  | 'workingnomads'
  | 'adzuna';

/** Hiring systems that host the career pages of single companies. */
export type CompanyPlatform =
  'greenhouse' | 'ashby' | 'lever' | 'recruitee' | 'workable' | 'smartrecruiters' | 'workday';

/** A company whose career page the user added, e.g. { platform: 'greenhouse', company: 'gitlab' }. */
export interface CompanyBoard {
  readonly platform: CompanyPlatform;
  readonly company: string;
}

/** "manual": a job the user typed in. */
export type SourceId = BoardId | CompanyPlatform | 'manual';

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
  /** Set when the board itself tells hybrid, on-site and remote apart. */
  readonly arrangement?: ArrangementKind;
  /** Plain text, tags and HTML removed. */
  readonly description: string;
  readonly tags: readonly string[];
  /** ISO date-time, or undefined when the board does not say. */
  readonly postedAt?: string;
  readonly salary?: string;
  readonly jobType?: string;
  /** Country the board is about when the location does not say (Arbeitnow lists jobs in Germany). */
  readonly countryHint?: string;
  /** Last day to apply, when the board gives one. */
  readonly expiresAt?: string;
  readonly logo?: string;
  /** The same vacancy on other boards. */
  readonly alternates?: readonly { readonly source: SourceId; readonly url: string }[];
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
  /** One side says nothing about this aspect: it is left out of the score instead of counting as zero. */
  readonly notRated?: boolean;
  /** The total score may not be higher than this, with the reason for it. */
  readonly cap?: { readonly max: number; readonly reason: string };
}

/** How many of the skills a posting asks for the person has. */
export interface Coverage {
  readonly have: number;
  readonly total: number;
}

export type Verdict = 'strong' | 'good' | 'partial' | 'weak';

export interface ScoredJob {
  readonly job: Job;
  /** 0-100. */
  readonly score: number;
  readonly verdict: Verdict;
  readonly blocked: boolean;
  readonly excluded: boolean;
  /** Named in the posting and in the profile. */
  readonly matchedSkills: readonly string[];
  /** What is asked for and not met, as the posting means it ("Java or Ruby"). The other lists of missing skills too. */
  readonly missingSkills: readonly string[];
  readonly reasons: readonly Reason[];
  readonly breakdown: readonly RuleResult[];
  /** Can the person take the job? Separate from the score, which says how well it fits. */
  readonly eligibility: Eligibility;
  readonly indicators: Indicators;
  /** Every requirement and whether it is met. */
  readonly requirements: readonly UnitResult[];
  readonly mandatory: Coverage;
  readonly preferred: Coverage;
  readonly missingMandatory: readonly string[];
  readonly missingPreferred: readonly string[];
  /** What was read from the posting: used by filters, statistics and the match details. */
  readonly features: JobFeatures;
  /** Moved up or down by what the user prefers, when they switched that on. The score is not changed. */
  readonly preference?: { readonly points: number; readonly reasons: readonly string[] };
}
