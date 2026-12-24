/**
 * Experience and level: the level the posting states against the person's, and its years against theirs.
 *  - same level 10, one step apart 5, further 0; a posting with no level 7 (most have none);
 *  - more than one year short of what it asks for: at most 2 points; clearly short: the score is limited too;
 *  - a job for interns, graduates or beginners, for someone experienced: no points and a low limit, however many skills
 *    match (an internship even takes points away);
 *  - far more years than the posting's upper limit, or two levels below: limited, because such applications rarely work.
 * The person decides: `lowerLevels` lifts the limits for jobs below their level, and `levels` names the wanted ones.
 */
import { LEVELS } from '../../knowledge/titles';
import type { Reason, RuleResult } from '../../model/types';
import { describeYears } from '../experience';
import { DEFAULT_LIMITS } from '../limits';
import type { RuleContext, ScoringRule } from './rule';

/** Years above the upper limit that still pass as a normal difference. */
const TOLERANCE = 3;
const rank = (level: (typeof LEVELS)[number]): number => LEVELS.indexOf(level);

export class SeniorityRule implements ScoringRule {
  readonly name = 'level';
  readonly max = 10;

  evaluate({ features, index, limits = DEFAULT_LIMITS }: RuleContext): RuleResult {
    const { level: mine, yearsOfExperience: all, relevantYears, preference } = index.profile;
    const { level: theirs, experience: demand } = features;
    const years = relevantYears ?? all;
    const have = relevantYears === undefined ? `${all}` : `${relevantYears} in this profession (${all} in all)`;
    const chosen = preference.levels ?? [];
    const wantsLower = preference.lowerLevels === true;
    const wantsThis = theirs !== undefined && chosen.includes(theirs);
    const gap = theirs ? rank(theirs) - rank(mine) : 0;
    const reasons: Reason[] = [];
    const result = (points: number, cap?: RuleResult['cap']): RuleResult => ({
      rule: this.name,
      points,
      max: this.max,
      reasons,
      ...(cap ? { cap } : {}),
    });
    const limit = (name: 'careerStart' | 'overqualified' | 'underqualified', why: string) => ({
      max: limits[name],
      reason: `${why}: score limited to ${limits[name]}`,
    });

    const forBeginners = demand?.audience !== undefined || (demand?.max !== undefined && demand.max <= 2);
    const experienced = rank(mine) >= rank('senior') || years >= (demand?.max ?? 1) + TOLERANCE;
    if (demand && forBeginners && experienced && !wantsThis) {
      const asks = describeYears(demand);
      const kind = demand.audience === 'intern' ? 'An internship or trainee role' : 'Meant for the start of a career';
      const text = `${kind}${asks ? ` (${asks})` : ''}, you have ${have} years`;
      if (wantsLower) {
        reasons.push({ kind: 'info', text });
        return result(5);
      }
      reasons.push({ kind: 'warning', text });
      return result(demand.audience === 'intern' ? -15 : 0, limit('careerStart', 'Below your level'));
    }

    let points = 7;
    let cap: RuleResult['cap'];
    if (theirs && chosen.length > 0) {
      points = wantsThis ? 10 : 2;
      reasons.push(
        wantsThis
          ? { kind: 'plus', text: `A ${theirs} role, one of the levels you chose` }
          : { kind: 'minus', text: `A ${theirs} role, not one of the levels you chose` },
      );
      if (!wantsThis && !(wantsLower && gap < 0)) cap = limit('overqualified', 'Not a level you chose');
    } else if (theirs && gap === 0) {
      points = 10;
      reasons.push({ kind: 'plus', text: `A ${theirs} role, as your level` });
    } else if (theirs && Math.abs(gap) === 1) {
      points = 5;
      reasons.push({ kind: 'info', text: `A ${theirs} role: one step ${gap > 0 ? 'up' : 'down'} from ${mine}` });
    } else if (theirs) {
      points = wantsLower && gap < 0 ? 5 : 0;
      reasons.push({ kind: points ? 'info' : 'minus', text: `A ${theirs} role, you are ${mine}` });
      if (!points)
        cap = gap > 0 ? limit('underqualified', 'Above your level') : limit('overqualified', 'Below your level');
    }

    if (demand && (demand.min !== undefined || demand.max !== undefined)) {
      const { min = 0, max } = demand;
      const text = `Asks for ${describeYears(demand)}, you have ${have}`;
      const short = min - years;
      if (short > 1) {
        points = Math.min(points, 2);
        reasons.push({ kind: 'minus', text });
        if (demand.equivalent) reasons.push({ kind: 'info', text: 'It also accepts equivalent experience' });
        else if (short >= TOLERANCE) cap = limit('underqualified', 'Much more experience asked for');
      } else if (max !== undefined && years > max + TOLERANCE && !wantsLower && !wantsThis) {
        points = Math.min(points, 3);
        reasons.push({ kind: 'minus', text: `${text}: you may be overqualified` });
        cap ??= limit('overqualified', 'More experience than it looks for');
      } else {
        if (!theirs) points = 9;
        reasons.push({ kind: 'plus', text });
      }
    }
    return result(points, cap);
  }
}
