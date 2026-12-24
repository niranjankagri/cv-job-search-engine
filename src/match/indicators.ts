/** The parts of a match that people ask about one by one, next to the one number. */
import type { RuleResult } from '../model/types';
import type { JobConfidence } from './confidence';

export type ExperienceFit = 'fits' | 'close' | 'below' | 'above' | 'unstated';

export interface Indicators {
  /** 0-100: skills, role, responsibilities and industry, without place, age or salary. */
  readonly professional: number;
  readonly experience: ExperienceFit;
  readonly confidence: JobConfidence;
}

export const EXPERIENCE_LABEL: Readonly<Record<ExperienceFit, string>> = {
  fits: 'Fits your experience',
  close: 'Close to your experience',
  below: 'Below your experience',
  above: 'Above your experience',
  unstated: 'Not stated',
};

const PROFESSIONAL = ['skills', 'title', 'duties', 'background'];

export function professionalMatch(breakdown: readonly RuleResult[], weightOf: (rule: RuleResult) => number): number {
  const rated = breakdown.filter((r) => PROFESSIONAL.includes(r.rule) && !r.notRated && r.max > 0);
  const total = rated.reduce((sum, r) => sum + weightOf(r), 0);
  if (total === 0) return 0;
  return Math.max(0, Math.round((100 * rated.reduce((sum, r) => sum + (r.points / r.max) * weightOf(r), 0)) / total));
}
