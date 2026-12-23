/**
 * Remotive (remote jobs, worldwide). API: https://remotive.com/api/remote-jobs ; terms: link back, do not
 * re-publish elsewhere, call it rarely (its public feed is delayed anyway).
 *
 * Checked 22 Dec 2026: the public feed returns the same small set of newest jobs whatever `search`, `category` or
 * `limit` say, so one plain request is made and the scorer does the ranking.
 */
import type { Job } from '../../model/types';
import { htmlToText, decodeEntities } from '../html';
import { isObject, isoDate, str, strings, type JobSource } from './source';

const HOUR = 3_600_000;

export class RemotiveSource implements JobSource {
  readonly info = {
    id: 'remotive',
    name: 'Remotive',
    homepage: 'https://remotive.com',
    description: 'Remote jobs, many fields, worldwide',
    cacheMs: 6 * HOUR,
  } as const;

  urls(): string[] {
    return ['https://remotive.com/api/remote-jobs'];
  }

  parse(body: unknown): Job[] {
    if (!isObject(body) || !Array.isArray(body.jobs)) return [];
    return body.jobs.filter(isObject).flatMap((item): Job[] => {
      const id = str(item, 'id');
      const title = decodeEntities(str(item, 'title'));
      const url = str(item, 'url');
      if (!id || !title || !url) return [];
      // Remotive dates have no time zone; they are UTC.
      const date = str(item, 'publication_date');
      const postedAt = isoDate(date && !/[zZ]|[+-]\d\d:?\d\d$/.test(date) ? `${date}Z` : date);
      const salary = str(item, 'salary');
      const logo = str(item, 'company_logo');
      const jobType = str(item, 'job_type').replace(/_/g, ' ');
      return [
        {
          id: `remotive:${id}`,
          source: 'remotive',
          title,
          company: decodeEntities(str(item, 'company_name')),
          url,
          location: str(item, 'candidate_required_location') || 'Worldwide',
          remote: true,
          description: htmlToText(str(item, 'description')),
          tags: [...strings(item, 'tags'), str(item, 'category')].filter(Boolean),
          ...(postedAt ? { postedAt } : {}),
          ...(salary ? { salary } : {}),
          ...(jobType ? { jobType } : {}),
          ...(logo ? { logo } : {}),
        },
      ];
    });
  }
}
