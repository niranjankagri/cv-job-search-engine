/**
 * Skills: the biggest part of the score (45 of 100).
 *
 * Two questions, weighted 55/45:
 * - coverage: how much of what the posting asks for does the person have? (matched / skills the posting names)
 * - depth: how many of the person's skills does the posting use? (matched / 4, capped at 1), so a posting that
 *   names only one skill, which the person has, does not get full points from coverage alone.
 * Core skills count 1, other profile skills 0.75. Soft skills are left out: almost every posting names them.
 * Skills the dictionary does not know (from the CV's own skills section) are found in the posting text too.
 */
import type { Reason, RuleResult } from '../../model/types';
import { listOf, type RuleContext, type ScoringRule } from './rule';

export class SkillRule implements ScoringRule {
  readonly name = 'skills';
  readonly max = 45;

  evaluate({ features, index }: RuleContext): RuleResult {
    const asked = features.hardSkills;
    const matched = asked.filter((skill) => index.skillNames.has(skill.toLowerCase()));
    const custom = index.customSkills?.find(features.text).map((hit) => hit.name) ?? [];
    const allMatched = [...new Set([...matched, ...custom])];
    const missing = asked.filter((skill) => !index.skillNames.has(skill.toLowerCase()));

    if (allMatched.length === 0) {
      const reasons = asked.length
        ? [{ kind: 'minus' as const, text: `None of your skills is named. It asks for ${listOf(asked)}` }]
        : [{ kind: 'info' as const, text: 'The posting names no skills the engine recognises' }];
      return { rule: this.name, points: 0, max: this.max, reasons };
    }

    const weight = (skill: string) => (index.coreNames.has(skill.toLowerCase()) ? 1 : 0.75);
    const weighted = allMatched.reduce((sum, skill) => sum + weight(skill), 0);
    const coverage = asked.length > 0 ? Math.min(1, matched.reduce((s, k) => s + weight(k), 0) / asked.length) : 0.5;
    const depth = Math.min(1, weighted / 4);
    const points = Math.round(this.max * (0.55 * coverage + 0.45 * depth) * 10) / 10;

    const reasons: Reason[] = [
      {
        kind: 'plus',
        text: asked.length
          ? `${matched.length} of the ${asked.length} skills it names are yours: ${listOf(allMatched)}`
          : `Mentions your skills: ${listOf(allMatched)}`,
      },
    ];
    if (missing.length) reasons.push({ kind: 'minus', text: `Not in your profile: ${listOf(missing)}` });
    return { rule: this.name, points, max: this.max, reasons };
  }
}
