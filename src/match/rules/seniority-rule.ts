/**
 * Level (10 of 100): the level the title states against the person's level, and the years the posting asks for
 * against the person's years.
 *  - same level 10, one step apart 5, further 0; a title with no level word 7 (most titles have none);
 *  - asks for more than one year beyond the person's experience: at most 2 points;
 *  - an internship or apprenticeship for someone mid-level or above: -15 (it would rank high on skills alone).
 */
import { LEVELS } from '../../knowledge/titles';
import type { Reason, RuleResult } from '../../model/types';
import type { RuleContext, ScoringRule } from './rule';

export class SeniorityRule implements ScoringRule {
  readonly name = 'level';
  readonly max = 10;

  evaluate({ features, index }: RuleContext): RuleResult {
    const { level: mine, yearsOfExperience: years, relevantYears } = index.profile;
    const reasons: Reason[] = [];
    let points = 7;
    if (features.level) {
      const gap = LEVELS.indexOf(features.level) - LEVELS.indexOf(mine);
      if (gap === 0) {
        points = 10;
        reasons.push({ kind: 'plus', text: `A ${features.level} role, as your level` });
      } else if (Math.abs(gap) === 1) {
        points = 5;
        reasons.push({
          kind: 'info',
          text: `A ${features.level} role: one step ${gap > 0 ? 'up' : 'down'} from ${mine}`,
        });
      } else if (features.level === 'intern' && LEVELS.indexOf(mine) >= LEVELS.indexOf('mid')) {
        points = -15;
        reasons.push({ kind: 'warning', text: `An internship or trainee role, you are ${mine}` });
      } else {
        points = 0;
        reasons.push({ kind: 'minus', text: `A ${features.level} role, you are ${mine}` });
      }
    }
    if (features.requiredYears !== undefined) {
      const have = relevantYears === undefined ? `${years}` : `${relevantYears} in this profession (${years} in all)`;
      if ((relevantYears ?? years) + 1 < features.requiredYears) {
        points = Math.min(points, 2);
        reasons.push({ kind: 'minus', text: `Asks for ${features.requiredYears}+ years, you have ${have}` });
      } else {
        reasons.push({ kind: 'plus', text: `Asks for ${features.requiredYears}+ years, you have ${have}` });
      }
    }
    return { rule: this.name, points, max: this.max, reasons };
  }
}
