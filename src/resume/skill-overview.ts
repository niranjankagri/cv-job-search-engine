/**
 * What a job asks for against what a resume shows, sorted by what it means for the application: required or not,
 * met or not, met by an alternative, proven at work or only listed.
 */
import { coverageOf, isAlternative, unitLabel, type UnitResult } from '../match/coverage';
import type { Coverage } from '../model/types';
import { labelIn, matchReport, type Requirement } from './requirement';
import type { Resume } from './resume';

export interface SkillOverview {
  readonly mandatory: Coverage;
  readonly mandatoryMet: readonly string[];
  readonly mandatoryMissing: readonly string[];
  readonly optionalMet: readonly string[];
  readonly optionalMissing: readonly string[];
  /** "Java or Ruby", and what of it is there. */
  readonly alternatives: readonly { readonly asked: string; readonly have: string }[];
  /** Asked for, and shown in a job or project. */
  readonly proven: readonly string[];
  /** Asked for, but only in the list of skills. */
  readonly listedOnly: readonly string[];
}

export function skillOverview(requirement: Requirement, resume: Resume): SkillOverview {
  const report = matchReport(requirement, resume);
  const word = labelIn(requirement);
  const label = ({ unit }: UnitResult) => unitLabel(unit, word);
  const by = (mandatory: boolean, met: boolean) =>
    report.requirements.filter((r) => (r.unit.necessity === 'mandatory') === mandatory && r.met === met).map(label);
  return {
    mandatory: coverageOf(report.requirements, 'mandatory'),
    mandatoryMet: by(true, true),
    mandatoryMissing: by(true, false),
    optionalMet: by(false, true),
    optionalMissing: by(false, false),
    alternatives: report.requirements
      .filter((r) => r.met && isAlternative(r.unit) && r.have.length < Math.max(2, r.unit.skills.length))
      .map((r) => ({ asked: label(r), have: [...r.have.map(word), ...r.instead].join(', ') })),
    proven: report.proven.map((s) => s.label),
    listedOnly: report.listedOnly.map((s) => s.label),
  };
}
