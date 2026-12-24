/** Up to four jobs side by side: one row per question, with the rows marked in which the jobs differ. */
import { ELIGIBILITY_LABEL } from '../match/eligibility';
import { benefitsOf } from '../match/benefits';
import { describeYears } from '../match/experience';
import { EXPERIENCE_LABEL } from '../match/indicators';
import type { Statement } from '../match/statements';
import { describeScope } from '../match/work-location';
import type { ScoredJob } from '../model/types';

export const MAX_COMPARED = 4;
export const NOT_GIVEN = 'Not given';

export interface ComparisonRow {
  readonly label: string;
  /** One per job, in their order. */
  readonly values: readonly string[];
  /** The jobs give different answers. A job that says nothing is no difference by itself. */
  readonly differs: boolean;
  /** Index of the one best job in this row, where "better" is not a matter of taste. */
  readonly best?: number;
}

const list = (items: readonly string[], max = 6): string =>
  items.length === 0
    ? ''
    : items.slice(0, max).join(', ') + (items.length > max ? ` and ${items.length - max} more` : '');
const statement = ({ status, evidence }: Statement): string =>
  status === 'unknown'
    ? 'Not mentioned'
    : `${{ available: 'Offered', unavailable: 'Not offered', conflicting: 'Unclear' }[status]}${evidence[0] ? `: "${evidence[0]}"` : ''}`;

/** The highest number, when exactly one job has it. */
function bestOf(numbers: readonly (number | undefined)[]): number | undefined {
  const known = numbers.filter((n): n is number => n !== undefined);
  if (known.length < 2) return undefined;
  const top = Math.max(...known);
  return known.filter((n) => n === top).length === 1 ? numbers.indexOf(top) : undefined;
}

export function compareJobs(results: readonly ScoredJob[]): ComparisonRow[] {
  const row = (label: string, value: (r: ScoredJob) => string, rate?: (r: ScoredJob) => number | undefined) => {
    const values = results.map((r) => value(r) || NOT_GIVEN);
    const best = rate && bestOf(results.map(rate));
    const known = new Set(values.filter((v) => v !== NOT_GIVEN));
    return { label, values, differs: known.size > 1, ...(best === undefined ? {} : { best }) };
  };
  const covered = ({ mandatory: { have, total } }: ScoredJob) => (total > 0 ? have / total : undefined);
  const salaries = results.map((r) => r.features.salary);
  const oneCurrency = new Set(salaries.map((s) => s?.currency)).size === 1;
  return [
    row(
      'Overall match',
      (r) => `${r.score} of 100`,
      (r) => r.score,
    ),
    row(
      'Professional match',
      (r) => `${r.indicators.professional}%`,
      (r) => r.indicators.professional,
    ),
    row(
      'Required skills',
      ({ mandatory: { have, total } }) => (total > 0 ? `${have} of ${total}` : 'None named as required'),
      covered,
    ),
    row('Missing skills', (r) => list([...new Set([...r.missingMandatory, ...r.missingSkills])]) || 'None'),
    row('Eligibility', (r) =>
      [ELIGIBILITY_LABEL[r.eligibility.status], r.eligibility.issues[0]?.text ?? r.eligibility.basis.text].join(': '),
    ),
    row('Experience asked for', ({ features: { experience } }) => {
      const years = experience ? describeYears(experience) : '';
      return years || (experience?.audience ? 'Beginners' : '');
    }),
    row('Level', ({ features: { level } }) => (level ? level.charAt(0).toUpperCase() + level.slice(1) : '')),
    row('Your experience', (r) => EXPERIENCE_LABEL[r.indicators.experience]),
    row(
      'Salary',
      (r) => r.job.salary ?? '',
      (r) => (oneCurrency ? r.features.salary?.yearlyMax : undefined),
    ),
    row('Contract', (r) => list(r.features.employment) || (r.job.jobType ?? '')),
    row('Location', (r) => r.job.location),
    row('Way of working', (r) => describeScope(r.eligibility.scope, r.features)),
    row('Where you must live', (r) => (r.features.hiringLimit ? `"${r.features.hiringLimit.evidence}"` : '')),
    row('Visa sponsorship', (r) => statement(r.features.visa)),
    row('Relocation help', (r) => statement(r.features.relocation)),
    row('Languages', ({ features: { languages, writtenIn } }) =>
      list([
        ...languages.map((l) => `${l.name}${l.level ? ` ${l.level}` : ''}${l.required ? '' : ' (a plus)'}`),
        ...(writtenIn ? [`posting in ${writtenIn}`] : []),
      ]),
    ),
    row(
      'Posted',
      (r) => r.job.postedAt?.slice(0, 10) ?? '',
      (r) => (r.job.postedAt ? Date.parse(r.job.postedAt.slice(0, 10)) : undefined),
    ),
    row('Benefits', (r) => list(benefitsOf(r.job.description))),
    row('Responsibilities', (r) => r.features.duties.slice(0, 4).join('\n')),
  ];
}
