/**
 * Skills: the biggest part of the score (45 of 100).
 *
 * Two questions, weighted 55/45:
 * - coverage: how much of what the posting asks for does the person have? (met requirements / all; "Java or Ruby" is
 *   one requirement, met by either)
 * - depth: how many of the person's skills does the posting use? (matched / 4, capped at 1), so a posting that
 *   names only one skill, which the person has, does not get full points from coverage alone.
 * What a posting requires weighs most, what it only names less than half of that, a plus little, and what it says is
 * not needed nothing. Whoever lacks several required skills is limited, however many others they have.
 * Core skills count 1, other profile skills 0.75. Soft skills are left out: almost every posting names them.
 * Tools of many professions (Agile, Jira, Office) count little towards depth outside the person's own profession, and a
 * job that shares nothing else is limited.
 * Skills the dictionary does not know (from the CV's own skills section) are found in the posting text too.
 */
import { isGenericSkill } from '../../knowledge';
import type { Reason, RuleResult } from '../../model/types';
import { checkUnits, coverageOf, isAlternative, unitLabel, type UnitResult } from '../coverage';
import { DEFAULT_LIMITS } from '../limits';
import { listOf, sameProfession, type RuleContext, type ScoringRule } from './rule';

/** How much a missing skill weighs, by what the posting says about it. */
const WEIGHT = { mandatory: 1, mentioned: 0.4, preferred: 0.15, unnecessary: 0 } as const;

/** What a skill of many professions counts outside the person's own. */
const GENERIC_SHARE = 0.3;
const ONLY_GENERIC = 'Only general skills in common, none of the profession: score limited';

/** One missing skill can be learned; several of the required ones mean another job. */
function missingRequired(results: readonly UnitResult[], limit: number): { max: number; reason: string }[] {
  const { have, total } = coverageOf(results, 'mandatory');
  const missing = total - have;
  if (limit >= 100 || missing < 2 || have / total >= 0.75) return [];
  const max = have / total < 1 / 3 ? Math.max(0, limit - 20) : have / total < 0.6 ? limit : Math.min(100, limit + 10);
  return [{ max, reason: `${missing} of ${total} required skills are missing: score limited to ${max}` }];
}

export class SkillRule implements ScoringRule {
  readonly name = 'skills';
  readonly max = 45;

  evaluate({ features, index, limits = DEFAULT_LIMITS }: RuleContext): RuleResult {
    const asked = features.hardSkills.filter((skill) => !index.impliedNames.has(skill.toLowerCase()));
    const matched = asked.filter((skill) => index.skillNames.has(skill.toLowerCase()));
    const custom = index.customSkills?.find(features.text).map((hit) => hit.name) ?? [];
    const allMatched = [...new Set([...matched, ...custom])];
    const units = features.units.filter((u) => !u.skills.some((skill) => index.impliedNames.has(skill.toLowerCase())));
    const results = checkUnits(units, (skill) => index.skillNames.has(skill.toLowerCase()));

    const met = results.filter((r) => r.met);
    if (allMatched.length === 0 && met.length === 0) {
      const reasons = asked.length
        ? [{ kind: 'minus' as const, text: `None of your skills is named. It asks for ${listOf(asked)}` }]
        : [{ kind: 'info' as const, text: 'The posting names no skills the engine recognises' }];
      return { rule: this.name, points: 0, max: this.max, reasons };
    }

    const weight = (skill: string) => (index.coreNames.has(skill.toLowerCase()) ? 1 : 0.75);
    const own = sameProfession(index, features);
    const generic = (skill: string) => !own && isGenericSkill(skill);
    const weighted = allMatched.reduce((sum, skill) => sum + weight(skill) * (generic(skill) ? GENERIC_SHARE : 1), 0);
    /** 0-1: the best of the person's skills that this requirement counts. */
    const share = ({ unit, have, instead }: UnitResult): number => {
      const best = [...have.map(weight), ...instead.map(() => 0.75)].sort((a, b) => b - a).slice(0, unit.needed);
      return best.reduce((sum, value) => sum + value, 0) / unit.needed;
    };
    const total = units.reduce((sum, unit) => sum + WEIGHT[unit.necessity], 0);
    const coverage = total > 0 ? results.reduce((sum, r) => sum + share(r) * WEIGHT[r.unit.necessity], 0) / total : 0.5;
    const depth = Math.min(1, weighted / 4);
    const points = Math.round(this.max * (0.55 * coverage + 0.45 * depth) * 10) / 10;

    // The number counts what the posting asks for, so only those names stand beside it.
    const asks = new Set(units.flatMap((unit) => unit.skills));
    const [counted, extra] = [allMatched.filter((s) => asks.has(s)), allMatched.filter((s) => !asks.has(s))];
    const names =
      counted.length > 0 && extra.length > 0
        ? `${listOf(counted)}. Also in the text: ${listOf(extra)}`
        : listOf(allMatched);
    const reasons: Reason[] = [
      {
        kind: 'plus',
        text: !units.length
          ? `Mentions your skills: ${listOf(allMatched)}`
          : units.some(isAlternative)
            ? `You meet ${met.length} of its ${units.length} skill requirements, with ${names}`
            : `${met.length} of the ${units.length} skills it names are yours: ${names}`,
      },
    ];
    const lacks = (necessity: string) =>
      results.filter((r) => !r.met && r.unit.necessity === necessity).map((r) => unitLabel(r.unit));
    const [required, named, plus] = [lacks('mandatory'), lacks('mentioned'), lacks('preferred')];
    if (required.length) reasons.push({ kind: 'minus', text: `Required, not in your profile: ${listOf(required)}` });
    if (named.length) reasons.push({ kind: 'minus', text: `Not in your profile: ${listOf(named)}` });
    if (plus.length) reasons.push({ kind: 'info', text: `A plus, not in your profile: ${listOf(plus)}` });
    const caps = [
      ...(allMatched.length > 0 && allMatched.every(generic)
        ? [{ max: limits.genericSkills, reason: ONLY_GENERIC }]
        : []),
      ...missingRequired(results, limits.missingRequired),
    ];
    const cap = caps.sort((a, b) => a.max - b.max)[0];
    return { rule: this.name, points, max: this.max, reasons, ...(cap ? { cap } : {}) };
  }
}
