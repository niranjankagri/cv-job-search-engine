/**
 * Language (no points, only deductions, up to -20): a posting that needs a language the person does not speak
 * well enough is a poor match however good the skills are. Common case: a German-language posting, or "fluent
 * German required", for someone who lists German at A2.
 *
 * "Well enough" is the level the posting names, otherwise B2 or better. A language listed without a level counts as enough (the CV did not say).
 * English is assumed for everyone: the engine reads English CVs and most postings are in English.
 */
import { levelRank, type LanguageLevel } from '../../knowledge/languages';
import type { Reason, RuleResult } from '../../model/types';
import type { RuleContext, ScoringRule } from './rule';

const B2 = levelRank('B2');

export class LanguageRule implements ScoringRule {
  readonly name = 'language';
  readonly max = 0;

  evaluate({ features, index }: RuleContext): RuleResult {
    const speaks = (name: string, level?: LanguageLevel): boolean => {
      if (name === 'English') return true;
      const language = index.profile.languages.find((l) => l.name === name);
      return (
        language !== undefined &&
        (language.level === undefined || levelRank(language.level) >= (level ? levelRank(level) : B2))
      );
    };
    const reasons: Reason[] = [];
    let points = 0;
    if (features.writtenIn && !speaks(features.writtenIn)) {
      points -= 15;
      reasons.push({ kind: 'warning', text: `The posting is written in ${features.writtenIn}` });
    }
    for (const demand of features.languages) {
      if (speaks(demand.name, demand.level) || demand.name === features.writtenIn) continue;
      if (demand.required) {
        points -= 10;
        reasons.push({
          kind: 'warning',
          text: `Asks for ${demand.name}, not at ${demand.level ?? 'B2'}+ in your profile`,
        });
      } else {
        reasons.push({ kind: 'info', text: `${demand.name} would be a plus` });
      }
    }
    return { rule: this.name, points: Math.max(-20, points), max: this.max, reasons };
  }
}
