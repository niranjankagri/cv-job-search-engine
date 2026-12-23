/**
 * The user's "never show me" words ("unpaid", "commission only", "night shift"): a posting that contains one is
 * excluded, whatever its score.
 */
import type { RuleResult } from '../../model/types';
import type { RuleContext, ScoringRule } from './rule';

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class ExcludeRule implements ScoringRule {
  readonly name = 'exclude';
  readonly max = 0;

  evaluate({ features, index }: RuleContext): RuleResult {
    const word = index.profile.excludeWords.find((w) =>
      w.trim()
        ? new RegExp(`(?<![\\p{L}\\p{N}])${escape(w.trim())}(?![\\p{L}\\p{N}])`, 'iu').test(features.text)
        : false,
    );
    return word
      ? { rule: this.name, points: 0, max: 0, reasons: [{ kind: 'info', text: `Contains "${word}"` }], excluded: true }
      : { rule: this.name, points: 0, max: 0, reasons: [] };
  }
}
