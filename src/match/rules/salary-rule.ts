/**
 * Salary (5) against the least the person wants. Left out of the score when either side does not name an amount, or
 * when the currencies differ: without exchange rates a comparison would be a guess.
 */
import type { RuleResult } from '../../model/types';
import type { RuleContext, ScoringRule } from './rule';

export class SalaryRule implements ScoringRule {
  readonly name = 'salary';
  readonly max = 5;

  evaluate({ features, index }: RuleContext): RuleResult {
    const wanted = index.profile.preference.salary;
    const { salary } = features;
    if (!wanted || !salary) return { rule: this.name, points: 0, max: this.max, reasons: [], notRated: true };
    if (salary.currency !== wanted.currency) {
      const text = `Salary is in ${salary.currency ?? 'an unnamed currency'}, your minimum in ${wanted.currency}: not compared`;
      return { rule: this.name, points: 0, max: this.max, reasons: [{ kind: 'info', text }], notRated: true };
    }
    if (salary.yearlyMax < wanted.min) {
      return {
        rule: this.name,
        points: 0,
        max: this.max,
        reasons: [{ kind: 'minus', text: 'Pays less than your minimum' }],
      };
    }
    const full = salary.yearlyMin >= wanted.min;
    const text = full ? 'Pays at least your minimum' : 'Its salary range reaches your minimum';
    return { rule: this.name, points: full ? 5 : 3, max: this.max, reasons: [{ kind: 'plus', text }] };
  }
}
