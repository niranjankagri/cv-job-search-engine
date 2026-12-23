/**
 * RemoteJobs.org (remote jobs in many fields: healthcare, finance, teaching, tech, ...). Keyword search through `q`,
 * one request per search phrase. API: https://remotejobs.org/developers/api (200 requests an hour, free, no key).
 * Terms: a visible link back to RemoteJobs.org (the page's footer) and the posting's own link on every job.
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isObject, isoDate, num, salaryText, str, strings, type JobSource, type SearchQuery } from './source';

const HOUR = 3_600_000;

export class RemoteJobsSource implements JobSource {
  readonly info = {
    id: 'remotejobs',
    name: 'RemoteJobs.org',
    homepage: 'https://remotejobs.org',
    description: 'Remote jobs in many fields, also healthcare, finance and teaching',
    cacheMs: 3 * HOUR,
  } as const;

  constructor(private readonly maxQueries = 3) {}

  urls(query: SearchQuery): string[] {
    return query.terms
      .slice(0, this.maxQueries)
      .map((term) => `https://remotejobs.org/api/v1/jobs?limit=50&sort=relevance&q=${encodeURIComponent(term)}`);
  }

  parse(body: unknown): Job[] {
    if (!isObject(body) || !Array.isArray(body.data)) return [];
    return body.data.filter(isObject).flatMap((item): Job[] => {
      const id = str(item, 'id');
      const title = decodeEntities(str(item, 'title'));
      const url = str(item, 'url');
      if (!id || !title || !url) return [];
      const place = isObject(item.location_normalization) ? str(item.location_normalization, 'work_arrangement') : '';
      const logo = isObject(item.company) ? str(item.company, 'logo_url') : '';
      const postedAt = isoDate(str(item, 'posted_at'));
      const salary =
        str(item, 'salary_text') ||
        salaryText(
          num(item, 'salary_min'),
          num(item, 'salary_max'),
          str(item, 'salary_currency'),
          str(item, 'salary_period'),
        );
      const jobType = strings(item, 'employment_types')
        .map((t) => t.toLowerCase().replace(/_/g, ' '))
        .join(', ');
      return [
        {
          id: `remotejobs:${id}`,
          source: 'remotejobs',
          title,
          company: isObject(item.company) ? decodeEntities(str(item.company, 'name')) : '',
          url,
          // Some locations are page furniture ("Full-Time Remote Apply now Refer Share:"). No location means the posting does not say who may apply; "Worldwide" would promise too much.
          location: /apply now/i.test(str(item, 'location'))
            ? 'Remote'
            : decodeEntities(str(item, 'location')) || 'Remote',
          remote: place !== 'hybrid' && place !== 'onsite',
          ...(place === 'hybrid' || place === 'onsite' ? { arrangement: place } : {}),
          description: htmlToText(str(item, 'description')),
          tags: isObject(item.category) ? [str(item.category, 'name')].filter(Boolean) : [],
          ...(postedAt ? { postedAt } : {}),
          ...(salary ? { salary } : {}),
          ...(jobType ? { jobType } : {}),
          ...(logo ? { logo } : {}),
        },
      ];
    });
  }
}
