/**
 * Scores jobs against a profile: runs every rule, weighs the results, scales them to 0-100 and keeps the reasons.
 *
 * A rule returns points out of its own maximum; its weight says how much that share counts (DEFAULT_WEIGHTS, which
 * the user can change in the settings). An aspect that the posting or the profile does not mention is "not rated" and
 * leaves the sum, so silence is neither good nor bad. The language rule only takes points away (up to 20).
 *
 * Limits, applied after the sum:
 * - a job that shares neither skills nor its role with the profile: 15. Without this a nurse would see "Senior
 *   Software Engineer, remote worldwide" as a 26;
 * - a job that needs a language the person lacks is "good" at best. Strong should mean "apply now";
 * - a posting that says almost nothing is never a strong match (match/confidence.ts);
 * - limits a rule sets itself: an unrelated profession (title rule), several required skills missing or only general
 *   ones in common (skill rule), a job far below or above the person's experience
 *   (seniority rule), an old posting (recency rule). The user can change them (match/limits.ts).
 *
 * The score says how well the work fits. Whether the person may take it is judged apart (match/eligibility.ts).
 * The rules are injected, so a test can score with one rule, and new rules plug in without touching this file.
 */
import { skillField } from '../knowledge';
import { LEVELS } from '../knowledge/titles';
import type { Job, Profile, Reason, RuleResult, ScoredJob, Verdict } from '../model/types';
import { checkUnits, coverageOf, unitLabel, unmet } from './coverage';
import { judgeEligibility } from './eligibility';
import { jobFeatures } from './job-features';
import { jobConfidence } from './confidence';
import { professionalMatch, type ExperienceFit } from './indicators';
import { DEFAULT_LIMITS, STRONG_SCORE, type ScoreLimits } from './limits';
import { BackgroundRule } from './rules/background-rule';
import { DutiesRule } from './rules/duties-rule';
import { ExcludeRule } from './rules/exclude-rule';
import { LanguageRule } from './rules/language-rule';
import { LocationRule } from './rules/location-rule';
import { RecencyRule } from './rules/recency-rule';
import { indexProfile, type ProfileIndex, type RuleContext, type ScoringRule } from './rules/rule';
import { SalaryRule } from './rules/salary-rule';
import { SeniorityRule } from './rules/seniority-rule';
import { SkillRule } from './rules/skill-rule';
import { TitleRule } from './rules/title-rule';

export const DEFAULT_RULES: readonly ScoringRule[] = [
  new SkillRule(),
  new TitleRule(),
  new DutiesRule(),
  new SeniorityRule(),
  new LocationRule(),
  new RecencyRule(),
  new BackgroundRule(),
  new SalaryRule(),
  new LanguageRule(),
  new ExcludeRule(),
];

/** How much each aspect counts, relative to the others. The names are the rules' names. */
export const DEFAULT_WEIGHTS = {
  skills: 45,
  title: 25,
  duties: 10,
  level: 15,
  place: 10,
  age: 5,
  background: 5,
  salary: 5,
} as const;
export type Weights = Readonly<Record<keyof typeof DEFAULT_WEIGHTS, number>>;

/** Skill + title points below this mean "not your field". */
export const RELEVANCE_MIN = 5;
export const GATED_MAX = 15;
/** Highest score for a posting that needs a language the person does not speak well enough. */
export const LANGUAGE_CAP = DEFAULT_LIMITS.language;

export function verdictOf(score: number): Verdict {
  return score >= STRONG_SCORE ? 'strong' : score >= 50 ? 'good' : score >= 30 ? 'partial' : 'weak';
}

/** Reasons in reading order: problems first (they decide whether to apply), then pluses, minuses, notes. */
const ORDER: Readonly<Record<Reason['kind'], number>> = { warning: 0, plus: 1, minus: 2, info: 3 };

const byName = (weights: Partial<Weights>, rule: string, fallback: number): number =>
  (weights as Readonly<Record<string, number | undefined>>)[rule] ?? fallback;

/** Share of the possible points, 0-100, before any limit. */
function weightedScore(breakdown: readonly RuleResult[], weights: Partial<Weights>): number {
  let points = 0;
  let total = 0;
  for (const result of breakdown) {
    if (result.notRated) continue;
    const weight = byName(weights, result.rule, result.max);
    points += result.max > 0 ? (result.points / result.max) * weight : result.points;
    total += weight;
  }
  return total > 0 ? Math.max(0, Math.min(100, Math.round((100 * points) / total))) : 0;
}

/** The lowest limit that applies, if it lowers the score. */
function limitOf(
  breakdown: readonly RuleResult[],
  score: number,
  { language, thinPosting }: ScoreLimits,
  thin: boolean,
): { max: number; reason?: string } | undefined {
  const limits: { max: number; reason?: string }[] = breakdown.flatMap((r) => (r.cap ? [r.cap] : []));
  const relevance = breakdown
    .filter((r) => r.rule === 'skills' || r.rule === 'title')
    .reduce((sum, r) => sum + r.points, 0);
  if (breakdown.some((r) => r.rule === 'skills') && relevance < RELEVANCE_MIN) {
    limits.push({ max: GATED_MAX, reason: 'Neither your skills nor your roles: score capped' });
  }
  if (breakdown.some((r) => r.rule === 'language' && r.points < 0)) limits.push({ max: language });
  if (thin && breakdown.some((r) => r.rule === 'skills'))
    limits.push({ max: thinPosting, reason: 'The posting says too little for a strong match' });
  return limits.filter((limit) => limit.max < score).sort((a, b) => a.max - b.max)[0];
}

const has = ({ skillNames, impliedNames }: ProfileIndex, skill: string): boolean =>
  skillNames.has(skill.toLowerCase()) || impliedNames.has(skill.toLowerCase());

function experienceFit({ features: { level, experience }, index: { profile } }: RuleContext): ExperienceFit {
  const years = profile.relevantYears ?? profile.yearsOfExperience;
  const gap = level ? LEVELS.indexOf(level) - LEVELS.indexOf(profile.level) : 0;
  const { min = 0, max = Infinity, audience } = experience ?? {};
  if (!level && !experience) return 'unstated';
  if ((audience && years > 3) || years > max + 3 || gap <= -2) return 'below';
  if (min - years >= 3 || gap >= 2) return 'above';
  return min - years > 1 || years > max + 1 || gap !== 0 ? 'close' : 'fits';
}

export class Scorer {
  constructor(
    private readonly rules: readonly ScoringRule[] = DEFAULT_RULES,
    private readonly now: () => Date = () => new Date(),
    private readonly weights: () => Partial<Weights> = () => DEFAULT_WEIGHTS,
    private readonly limits: () => ScoreLimits = () => DEFAULT_LIMITS,
  ) {}

  /** Scores and sorts: best first; jobs the person cannot take go to the end. */
  scoreAll(jobs: readonly Job[], profile: Profile): ScoredJob[] {
    const index = indexProfile(profile, (name) => skillField(name) !== undefined);
    const now = this.now();
    const weights = this.weights();
    const limits = this.limits();
    return jobs
      .map((job) => this.score({ job, features: jobFeatures(job), index, now, limits }, weights))
      .sort(
        (a, b) =>
          Number(a.blocked) - Number(b.blocked) ||
          b.score - a.score ||
          (b.job.postedAt ?? '').localeCompare(a.job.postedAt ?? ''),
      );
  }

  private score(context: RuleContext, weights: Partial<Weights>): ScoredJob {
    const { job, features, index, now, limits = DEFAULT_LIMITS } = context;
    const breakdown = this.rules.map((rule) => rule.evaluate(context));
    const full = weightedScore(breakdown, weights);
    const confidence = jobConfidence(job, features);
    const custom = index.customSkills?.find(features.text).map((hit) => hit.name) ?? [];
    const matchedSkills = [...features.hardSkills.filter((s) => index.skillNames.has(s.toLowerCase())), ...custom];
    const limit = limitOf(breakdown, full, limits, confidence.thin && custom.length < 2);
    const score = limit?.max ?? full;
    const place = breakdown.find((r) => r.rule === 'place');
    const eligibility = judgeEligibility(job, features, index.profile, now, place);
    const reasons: Reason[] = breakdown.flatMap((r) => r.reasons);
    if (limit?.reason) reasons.push({ kind: 'minus', text: limit.reason });
    for (const issue of eligibility.issues) {
      if (!reasons.some((r) => r.text === issue.text)) reasons.push({ kind: 'warning', text: issue.text });
    }
    const requirements = checkUnits(features.units, (skill) => has(index, skill));
    const missing = (...necessity: Parameters<typeof unmet> extends [unknown, ...infer N] ? N : never) =>
      unmet(requirements, ...necessity).map((r) => unitLabel(r.unit));
    return {
      job,
      score,
      verdict: verdictOf(score),
      blocked: eligibility.status === 'ineligible',
      excluded: breakdown.some((r) => r.excluded),
      matchedSkills,
      missingSkills: missing(),
      reasons: reasons.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]),
      breakdown,
      eligibility,
      indicators: {
        professional: professionalMatch(breakdown, (rule) => byName(weights, rule.rule, rule.max)),
        experience: experienceFit(context),
        confidence,
      },
      requirements,
      mandatory: coverageOf(requirements, 'mandatory'),
      preferred: coverageOf(requirements, 'preferred'),
      missingMandatory: missing('mandatory'),
      missingPreferred: missing('preferred'),
      features,
    };
  }
}
