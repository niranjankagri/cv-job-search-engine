/**
 * Test data builder for postings. Each job gets a unique id, so the job-features cache never mixes two tests.
 *   aJob().titled('Senior QA Engineer').describedAs('Selenium and Java').remoteFor('Europe').build()
 */
import type { Job, SourceId } from '../../src/model/types';

let counter = 0;

export class JobBuilder {
  private job: Job;

  constructor() {
    counter += 1;
    this.job = {
      id: `test:${counter}`,
      source: 'remotive',
      // Neutral on purpose: a title like "QA Engineer" would add a skill (QA) to every test job.
      title: 'Specialist',
      company: 'Example Ltd',
      url: `https://example.com/jobs/${counter}`,
      location: 'Worldwide',
      remote: true,
      description: '',
      tags: [],
      postedAt: '2026-12-20T00:00:00.000Z',
    };
  }

  titled(title: string): this {
    this.job = { ...this.job, title };
    return this;
  }

  describedAs(description: string): this {
    this.job = { ...this.job, description };
    return this;
  }

  tagged(...tags: string[]): this {
    this.job = { ...this.job, tags };
    return this;
  }

  remoteFor(location: string): this {
    this.job = { ...this.job, remote: true, location };
    return this;
  }

  onSiteIn(location: string, countryHint?: string): this {
    this.job = { ...this.job, remote: false, location, ...(countryHint ? { countryHint } : {}) };
    return this;
  }

  postedOn(iso: string | undefined): this {
    const { postedAt: _p, ...rest } = this.job;
    this.job = iso ? { ...rest, postedAt: iso } : rest;
    return this;
  }

  from(source: SourceId, company = this.job.company): this {
    this.job = { ...this.job, source, company };
    return this;
  }

  build(): Job {
    return this.job;
  }
}

export const aJob = (): JobBuilder => new JobBuilder();

export const TODAY = new Date('2026-12-22T12:00:00Z');
