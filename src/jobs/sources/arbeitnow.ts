/**
 * Arbeitnow (jobs in Europe, most of them in Germany; on-site, hybrid and remote). No keyword search: the newest
 * pages are fetched and ranked by the scorer. API: https://www.arbeitnow.com/api/job-board-api?page=N (300 a page).
 * Terms: free public API, link back to the site.
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isObject, isoDate, num, str, strings, type JobSource } from './source';

const HOUR = 3_600_000;

export class ArbeitnowSource implements JobSource {
  readonly info = {
    id: 'arbeitnow',
    name: 'Arbeitnow',
    homepage: 'https://www.arbeitnow.com',
    description: 'Jobs in Europe (mostly Germany), on-site and remote',
    cacheMs: 1 * HOUR,
  } as const;

  constructor(private readonly pages = 2) {}

  urls(): string[] {
    return Array.from({ length: this.pages }, (_, i) => `https://www.arbeitnow.com/api/job-board-api?page=${i + 1}`);
  }

  parse(body: unknown): Job[] {
    if (!isObject(body) || !Array.isArray(body.data)) return [];
    return body.data.filter(isObject).flatMap((item): Job[] => {
      const slug = str(item, 'slug');
      const title = decodeEntities(str(item, 'title'));
      const url = str(item, 'url');
      if (!slug || !title || !url) return [];
      const postedAt = isoDate(num(item, 'created_at'));
      const jobType = strings(item, 'job_types').join(', ');
      return [
        {
          id: `arbeitnow:${slug}`,
          source: 'arbeitnow',
          title,
          company: decodeEntities(str(item, 'company_name')),
          url,
          location: decodeEntities(str(item, 'location')),
          remote: item.remote === true,
          description: htmlToText(str(item, 'description')),
          tags: strings(item, 'tags'),
          countryHint: 'DE',
          ...(postedAt ? { postedAt } : {}),
          ...(jobType ? { jobType } : {}),
        },
      ];
    });
  }
}
