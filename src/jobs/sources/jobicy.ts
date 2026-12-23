/**
 * Jobicy (remote jobs). Keyword search through `tag`, one request per search phrase.
 * API: https://jobicy.com/api/jobs?count=...&tag=... (the unified endpoint; /api/v2/remote-jobs is legacy).
 * Short phrases find more (22 Dec 2026: "QA Engineer" 39 jobs, "QA Automation Engineer" 20).
 * Terms: credit Jobicy with a link, and send every "apply" to the posting's own URL.
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isObject, isoDate, num, salaryText, str, strings, type JobSource, type SearchQuery } from './source';

const HOUR = 3_600_000;

export class JobicySource implements JobSource {
  readonly info = {
    id: 'jobicy',
    name: 'Jobicy',
    homepage: 'https://jobicy.com',
    description: 'Remote jobs with salary and region',
    cacheMs: 2 * HOUR,
  } as const;

  constructor(private readonly maxQueries = 3) {}

  urls(query: SearchQuery): string[] {
    return query.terms
      .slice(0, this.maxQueries)
      .map((term) => `https://jobicy.com/api/jobs?count=50&tag=${encodeURIComponent(term)}`);
  }

  parse(body: unknown): Job[] {
    if (!isObject(body) || !Array.isArray(body.jobs)) return [];
    return body.jobs.filter(isObject).flatMap((item): Job[] => {
      const id = str(item, 'id');
      const title = decodeEntities(str(item, 'jobTitle'));
      const url = str(item, 'url');
      if (!id || !title || !url) return [];
      const postedAt = isoDate(str(item, 'pubDate'));
      const salary = salaryText(
        num(item, 'salaryMin'),
        num(item, 'salaryMax'),
        str(item, 'salaryCurrency'),
        str(item, 'salaryPeriod'),
      );
      const logo = str(item, 'companyLogo');
      const expiresAt = isoDate(str(item, 'expiryDate'));
      const jobType = strings(item, 'jobType').join(', ');
      const level = str(item, 'jobLevel');
      return [
        {
          id: `jobicy:${id}`,
          source: 'jobicy',
          title,
          company: decodeEntities(str(item, 'companyName')),
          url,
          location: decodeEntities(str(item, 'jobGeo')) || 'Worldwide',
          remote: true,
          description: htmlToText(str(item, 'jobDescription') || str(item, 'jobExcerpt')),
          tags: [...strings(item, 'jobIndustry').map(decodeEntities), ...(level && level !== 'Any' ? [level] : [])],
          ...(postedAt ? { postedAt } : {}),
          ...(salary ? { salary } : {}),
          ...(jobType ? { jobType } : {}),
          ...(logo ? { logo } : {}),
          ...(expiresAt ? { expiresAt } : {}),
        },
      ];
    });
  }
}
