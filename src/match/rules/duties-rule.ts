/**
 * Responsibilities (10): how many of the listed duties are about something the person has worked with. Only duties that
 * name a skill can be compared; "work closely with the team" is true everywhere. With fewer than two the posting is
 * not rated on this.
 */
import { isGenericSkill, skillMatcher } from '../../knowledge';
import type { RuleResult } from '../../model/types';
import type { RuleContext, ScoringRule } from './rule';

export class DutiesRule implements ScoringRule {
  readonly name = 'duties';
  readonly max = 10;

  evaluate({ features, index }: RuleContext): RuleResult {
    const knows = (skill: string) =>
      index.skillNames.has(skill.toLowerCase()) || index.impliedNames.has(skill.toLowerCase());
    const rated = features.duties
      .map((duty) => [
        ...skillMatcher()
          .find(duty)
          .map((hit) => hit.name),
        ...(index.customSkills?.find(duty).map((hit) => hit.name) ?? []),
      ])
      .map((skills) => skills.filter((skill) => !isGenericSkill(skill)))
      .filter((skills) => skills.length > 0);
    if (rated.length < 2) return { rule: this.name, points: 0, max: this.max, reasons: [], notRated: true };
    const known = rated.filter((skills) => skills.some((s) => knows(s) || !!index.customSkills?.find(s).length)).length;
    return {
      rule: this.name,
      points: Math.round((this.max * known * 10) / rated.length) / 10,
      max: this.max,
      reasons: [
        {
          kind: known * 2 >= rated.length ? 'plus' : 'minus',
          text: `You have worked with what ${known} of its ${rated.length} technical responsibilities are about`,
        },
      ],
    };
  }
}
