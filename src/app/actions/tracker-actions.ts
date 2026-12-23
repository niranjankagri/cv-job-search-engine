/** Saved jobs and what became of them. */
import type { Job } from '../../model/types';
import {
  changeStatus,
  editApplication,
  manualJob,
  startApplication,
  type ApplicationFields,
  type ApplicationStatus,
  type ManualJob,
} from '../../tracker/application';
import { keep, type ActionContext } from './context';

export class TrackerActions {
  constructor(private readonly context: ActionContext) {}

  toggleSaved(job: Job): void {
    const saved = { ...this.context.store.get().saved };
    if (saved[job.id]) delete saved[job.id];
    else saved[job.id] = job;
    keep(this.context, 'saved', saved);
  }

  /** Sets where the application stands. The job is kept whole, so it can be read after the posting is closed. */
  setStatus(job: Job, status: ApplicationStatus): void {
    const { applications } = this.context.store.get();
    const existing = applications[job.id];
    const now = this.context.now();
    const next = existing ? changeStatus(existing, status, now) : startApplication(job, status, now);
    keep(this.context, 'applications', { ...applications, [job.id]: next });
  }

  edit(id: string, fields: ApplicationFields): void {
    const { applications, saved } = this.context.store.get();
    const job = saved[id];
    const existing = applications[id] ?? (job && startApplication(job, 'saved', this.context.now()));
    if (existing) keep(this.context, 'applications', { ...applications, [id]: editApplication(existing, fields) });
  }

  /** A job found elsewhere. Returns its id. */
  add(entry: ManualJob, status: ApplicationStatus): string {
    const job = manualJob(entry, this.context.now());
    this.setStatus(job, status);
    return job.id;
  }

  remove(id: string): void {
    const applications = { ...this.context.store.get().applications };
    delete applications[id];
    keep(this.context, 'applications', applications);
  }
}
