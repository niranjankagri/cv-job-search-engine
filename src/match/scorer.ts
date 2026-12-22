/**
 * Scores jobs against a profile: runs every rule, adds the points, scales them to 0-100 and keeps the reasons.
 *
 * Weights (points out of 95, scaled to 100): skills 45, title 25, level 10, place 10, age 5. The language rule
 * only takes points away (up to 20); the exclude rule hides a job.
 *
 * Relevance gate: a job that shares neither skills nor its role with the profile is capped at 15, whatever level,
 * place and age give. Without it a nurse would see "Senior Software Engineer, remote worldwide" as a 26.
 * Language cap: a posting that needs a language the person lacks is at most a "good" match (59), never "strong":
 * strong should mean "apply now".
 *
 * The rules are injected, so a test can score with one rule, and new rules plug in without touching this file.
 */
import { skillField } from '../knowledge';
import type { Job, Profile, Reason, ScoredJob, Verdict } from '../model/types';
import { jobFeatures } from './job-features';
import { ExcludeRule } from './rules/exclude-rule';
import { LanguageRule } from './rules/language-rule';
import { LocationRule } from './rules/location-rule';
import { RecencyRule } from './rules/recency-rule';
import { indexProfile, type ScoringRule } from './rules/rule';
import { SeniorityRule } from './rules/seniority-rule';
import { SkillRule } from './rules/skill-rule';
import { TitleRule } from './rules/title-rule';

export const DEFAULT_RULES: readonly ScoringRule[] = [
  new SkillRule(),
  new TitleRule(),
  new SeniorityRule(),
  new LocationRule(),
  new RecencyRule(),
  new LanguageRule(),
  new ExcludeRule(),
];

/** Skill + title points below this mean "not your field". */
export const RELEVANCE_MIN = 5;
export const GATED_MAX = 15;
/** Highest score for a posting that needs a language the person does not speak well enough. */
export const LANGUAGE_CAP = 59;

export function verdictOf(score: number): Verdict {
  return score >= 70 ? 'strong' : score >= 50 ? 'good' : score >= 30 ? 'partial' : 'weak';
}

/** Reasons in reading order: problems first (they decide whether to apply), then pluses, minuses, notes. */
const ORDER: Readonly<Record<Reason['kind'], number>> = { warning: 0, plus: 1, minus: 2, info: 3 };

export class Scorer {
  private readonly maxPoints: number;

  constructor(
    private readonly rules: readonly ScoringRule[] = DEFAULT_RULES,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.maxPoints = rules.reduce((sum, rule) => sum + rule.max, 0);
  }

  /** Scores and sorts: best first; jobs the person cannot take go to the end. */
  scoreAll(jobs: readonly Job[], profile: Profile): ScoredJob[] {
    const index = indexProfile(profile, (name) => skillField(name) !== undefined);
    const now = this.now();
    const scored = jobs.map((job): ScoredJob => {
      const features = jobFeatures(job);
      const breakdown = this.rules.map((rule) => rule.evaluate({ job, features, index, now }));
      const points = breakdown.reduce((sum, r) => sum + r.points, 0);
      let score = this.maxPoints > 0 ? Math.max(0, Math.min(100, Math.round((100 * points) / this.maxPoints))) : 0;
      const relevance = breakdown
        .filter((r) => r.rule === 'skills' || r.rule === 'title')
        .reduce((sum, r) => sum + r.points, 0);
      const gated = breakdown.some((r) => r.rule === 'skills') && relevance < RELEVANCE_MIN && score > GATED_MAX;
      if (gated) score = GATED_MAX;
      if (breakdown.some((r) => r.rule === 'language' && r.points < 0)) score = Math.min(score, LANGUAGE_CAP);
      const matchedSkills = features.hardSkills.filter((s) => index.skillNames.has(s.toLowerCase()));
      return {
        job,
        score,
        verdict: verdictOf(score),
        blocked: breakdown.some((r) => r.blocked),
        excluded: breakdown.some((r) => r.excluded),
        matchedSkills: [...matchedSkills, ...(index.customSkills?.find(features.text).map((h) => h.name) ?? [])],
        missingSkills: features.hardSkills.filter((s) => !index.skillNames.has(s.toLowerCase())),
        reasons: [
          ...breakdown.flatMap((r) => r.reasons),
          ...(gated ? [{ kind: 'minus' as const, text: 'Neither your skills nor your roles: score capped' }] : []),
        ].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]),
        breakdown,
      };
    });
    return scored.sort(
      (a, b) =>
        Number(a.blocked) - Number(b.blocked) ||
        b.score - a.score ||
        (b.job.postedAt ?? '').localeCompare(a.job.postedAt ?? ''),
    );
  }
}
