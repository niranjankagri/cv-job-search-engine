/**
 * Background (5): the industry of the posting and the leadership it asks for, against the CV. Only what both sides
 * state is compared; a posting that names neither does not count for or against anyone.
 */
import type { Reason, RuleResult } from '../../model/types';
import type { RuleContext, ScoringRule } from './rule';

export class BackgroundRule implements ScoringRule {
  readonly name = 'background';
  readonly max = 5;

  evaluate({ features, index }: RuleContext): RuleResult {
    const { industries = [], leadership } = index.profile;
    const reasons: Reason[] = [];
    const parts: number[] = [];
    if (features.industries.length > 0 && industries.length > 0) {
      const shared = features.industries.filter((name) => industries.includes(name));
      parts.push(shared.length > 0 ? 1 : 0.4);
      if (shared.length > 0) reasons.push({ kind: 'plus', text: `Your industry: ${shared.join(', ')}` });
    }
    if (features.asksLeadership && leadership !== undefined) {
      parts.push(leadership ? 1 : 0);
      reasons.push(
        leadership
          ? { kind: 'plus', text: 'Asks for leadership, which your CV shows' }
          : { kind: 'minus', text: 'Asks for leadership, which your CV does not show' },
      );
    }
    if (parts.length === 0) return { rule: this.name, points: 0, max: this.max, reasons, notRated: true };
    const share = parts.reduce((sum, part) => sum + part, 0) / parts.length;
    return { rule: this.name, points: this.max * share, max: this.max, reasons };
  }
}
