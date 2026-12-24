/**
 * The groups of jobs and applications that the dashboard counts and opens. A number and the list behind it come from the
 * same definition here, so they cannot disagree.
 */
import type { EligibilityStatus } from '../match/eligibility';
import type { ScoredJob } from '../model/types';
import { everHad, isClosed, wasSent, type Application } from '../tracker/application';

export interface JobDataset {
  readonly label: string;
  readonly keep: (result: ScoredJob, fresh: ReadonlySet<string>) => boolean;
}

const status =
  (wanted: EligibilityStatus): JobDataset['keep'] =>
  ({ eligibility }) =>
    eligibility.status === wanted;

export const JOB_DATASETS = {
  discovered: { label: 'Jobs discovered', keep: () => true },
  strong: { label: 'Strong matches', keep: (r) => !r.blocked && r.verdict === 'strong' },
  fresh: { label: 'New since the search before', keep: (r, fresh) => fresh.has(r.job.id) },
  eligible: { label: 'Eligible now', keep: status('eligible') },
  relocation: { label: 'Eligible after relocation', keep: status('relocation') },
  sponsorship: { label: 'Eligible with sponsorship', keep: status('sponsorship') },
  check: { label: 'Verification required', keep: status('check') },
  ineligible: { label: 'Ineligible', keep: status('ineligible') },
} as const satisfies Readonly<Record<string, JobDataset>>;
export type JobDatasetId = keyof typeof JOB_DATASETS;

export const APPLICATION_DATASETS = {
  sent: { label: 'Applications sent', keep: wasSent },
  interviews: { label: 'Interviews scheduled', keep: (a: Application) => a.status === 'interview-scheduled' },
  offers: { label: 'Offers', keep: (a: Application) => everHad(a, 'offer', 'accepted') },
  rejected: { label: 'Rejected', keep: (a: Application) => a.status === 'rejected' },
  followUps: { label: 'Follow-ups planned', keep: (a: Application) => !!a.followUpOn && !isClosed(a.status) },
} as const satisfies Readonly<Record<string, { label: string; keep: (application: Application) => boolean }>>;
export type ApplicationDatasetId = keyof typeof APPLICATION_DATASETS;
