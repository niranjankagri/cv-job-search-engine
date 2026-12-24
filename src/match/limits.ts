/** From this score on a job is called a strong match. */
export const STRONG_SCORE = 70;

/**
 * Highest scores for jobs with a serious mismatch. Points alone cannot express these: a graduate job that names all
 * of a senior engineer's tools still collects most of the points. The user can change every limit in the settings;
 * 100 switches one off.
 */
export const DEFAULT_LIMITS = {
  /** Another profession than any of the person's. */
  unrelated: 29,
  /** Only tools and habits of many professions in common (Agile, Jira, Office), and another kind of role. */
  genericSkills: 39,
  /** Several of the required skills are missing. With most of them missing the limit is 20 lower. */
  missingRequired: 59,
  /** The posting says so little that its number means little. */
  thinPosting: 69,
  /** A required language the person does not speak well enough. */
  language: 59,
  /** A job for graduates, trainees or beginners, for someone with years of experience. */
  careerStart: 39,
  /** Clearly below the person's level, more experience than the posting's upper limit, or a level they ruled out. */
  overqualified: 59,
  /** Several years or two levels more than the person has. */
  underqualified: 59,
} as const;

export type ScoreLimits = Readonly<Record<keyof typeof DEFAULT_LIMITS, number>>;
