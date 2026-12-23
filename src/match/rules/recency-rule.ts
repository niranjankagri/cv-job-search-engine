/**
 * Age of the posting (5 of 100): newer postings get more points, because older ones are often filled already.
 * 0-3 days 5, up to a week 4, two weeks 3, a month 2, older 1, unknown 2.
 * Points alone let old postings with many matching skills lead the list, so age also limits the score: over a month
 * old is never a strong match, over two months never a good one.
 */
import type { RuleResult } from '../../model/types';
import type { RuleContext, ScoringRule } from './rule';

const DAY = 86_400_000;

export function ageInDays(postedAt: string | undefined, now: Date): number | undefined {
  if (!postedAt) return undefined;
  const time = Date.parse(postedAt);
  return Number.isNaN(time) ? undefined : Math.max(0, Math.floor((now.getTime() - time) / DAY));
}

/** [older than this many days, highest score], oldest first. */
export const AGE_CAPS: ReadonlyArray<readonly [days: number, max: number]> = [
  [60, 49],
  [30, 69],
];

export class RecencyRule implements ScoringRule {
  readonly name = 'age';
  readonly max = 5;

  evaluate({ job, now }: RuleContext): RuleResult {
    const days = ageInDays(job.postedAt, now);
    if (days === undefined) return { rule: this.name, points: 2, max: this.max, reasons: [] };
    const points = days <= 3 ? 5 : days <= 7 ? 4 : days <= 14 ? 3 : days <= 30 ? 2 : 1;
    const reasons = days > 30 ? [{ kind: 'info' as const, text: `Posted ${days} days ago: may be filled` }] : [];
    const cap = AGE_CAPS.find(([limit]) => days > limit);
    return {
      rule: this.name,
      points,
      max: this.max,
      reasons,
      ...(cap ? { cap: { max: cap[1], reason: `Older than ${cap[0]} days: score limited to ${cap[1]}` } } : {}),
    };
  }
}
