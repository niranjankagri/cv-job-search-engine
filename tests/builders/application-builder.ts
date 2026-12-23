/**
 * Test data builder for applications: anApplication().movedTo('applied', '2026-12-01').build()
 */
import type { Job } from '../../src/model/types';
import {
  changeStatus,
  editApplication,
  startApplication,
  type Application,
  type ApplicationFields,
  type ApplicationStatus,
} from '../../src/tracker/application';
import { aJob } from './job-builder';

export class ApplicationBuilder {
  private application: Application;

  constructor(job: Job) {
    this.application = startApplication(job, 'saved', new Date('2026-11-01T09:00:00Z'));
  }

  movedTo(status: ApplicationStatus, date: string): this {
    this.application = changeStatus(this.application, status, new Date(`${date}T10:00:00Z`));
    return this;
  }

  with(fields: ApplicationFields): this {
    this.application = editApplication(this.application, fields);
    return this;
  }

  build(): Application {
    return this.application;
  }
}

export const anApplication = (job: Job = aJob().build()): ApplicationBuilder => new ApplicationBuilder(job);

export const applicationsOf = (...list: Application[]): Record<string, Application> =>
  Object.fromEntries(list.map((a) => [a.id, a]));
