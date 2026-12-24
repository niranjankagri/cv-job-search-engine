/**
 * Language (no points, only deductions, up to -20): a posting that needs a language the person does not speak
 * well enough is a poor match however good the skills are. Common case: a German-language posting, or "fluent
 * German required", for someone who lists German at A2.
 * What "well enough" means is in match/language-fit.ts.
 */
import type { Reason, RuleResult } from '../../model/types';
import { languageGaps, speaks } from '../language-fit';
import type { RuleContext, ScoringRule } from './rule';

export class LanguageRule implements ScoringRule {
  readonly name = 'language';
  readonly max = 0;

  evaluate({ features, index: { profile } }: RuleContext): RuleResult {
    const gaps = languageGaps(features, profile);
    const points = gaps.reduce((sum, { name }) => sum - (name === features.writtenIn ? 15 : 10), 0);
    const reasons: Reason[] = [
      ...gaps.map(({ text }) => ({ kind: 'warning' as const, text })),
      ...features.languages
        .filter((l) => !l.required && l.name !== features.writtenIn && !speaks(profile, l.name, l.level))
        .map(({ name }) => ({ kind: 'info' as const, text: `${name} would be a plus` })),
    ];
    return { rule: this.name, points: Math.max(-20, points), max: this.max, reasons };
  }
}
