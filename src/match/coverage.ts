/**
 * How much of what a posting asks for someone has. The one place that decides whether a requirement is met: the job
 * cards, the score, the resume builder, the ATS check, the skill gaps, the interview preparation and the letters all
 * ask here, so they cannot contradict each other.
 */
import { equivalentsOf } from '../knowledge/equivalents';
import type { Coverage } from '../model/types';
import type { Necessity, RequirementUnit } from './requirements';

export interface UnitResult {
  readonly unit: RequirementUnit;
  /** The asked-for skills that are there. */
  readonly have: readonly string[];
  /** Skills of the same kind that count instead, for "or equivalent". */
  readonly instead: readonly string[];
  readonly met: boolean;
}

/** `has` says whether a skill (by its dictionary name) is there. */
export function checkUnits(units: readonly RequirementUnit[], has: (skill: string) => boolean): UnitResult[] {
  return units.map((unit) => {
    const have = unit.skills.filter(has);
    const instead =
      unit.open && have.length < unit.needed ? [...new Set(unit.skills.flatMap(equivalentsOf))].filter(has) : [];
    return { unit, have, instead, met: have.length + instead.length >= unit.needed };
  });
}

/** "Java", "Java or Ruby", "2 of Java, Python, JavaScript", "REST Assured or equivalent". */
export function unitLabel({ skills, needed, open }: RequirementUnit, name = (skill: string) => skill): string {
  const names = skills.map(name);
  const list =
    needed > 1
      ? `${needed} of ${names.join(', ')}`
      : names.length > 1
        ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`
        : (names[0] ?? '');
  return open ? `${list} or equivalent` : list;
}

export const isAlternative = ({ skills, open }: RequirementUnit): boolean => skills.length > 1 || open;

export const coverageOf = (results: readonly UnitResult[], ...necessities: readonly Necessity[]): Coverage => {
  const own = results.filter((r) => necessities.includes(r.unit.necessity));
  return { have: own.filter((r) => r.met).length, total: own.length };
};

export const unmet = (results: readonly UnitResult[], ...necessities: readonly Necessity[]): UnitResult[] =>
  results.filter((r) => !r.met && (necessities.length === 0 || necessities.includes(r.unit.necessity)));
