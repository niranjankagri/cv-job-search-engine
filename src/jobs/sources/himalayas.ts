/**
 * Himalayas (remote jobs worldwide). Keyword search; asked through the app's server, because it allows no calls from
 * web pages. API: https://himalayas.app/docs/remote-jobs-api (free, no key). Terms: name Himalayas as the source and
 * use its `applicationLink`.
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isObject, isoDate, num, salaryText, str, strings, type JobSource, type SearchQuery } from './source';

export class HimalayasSource implements JobSource {
  readonly info = {
    id: 'himalayas',
    name: 'Himalayas',
    homepage: 'https://himalayas.app',
    description: 'Remote jobs worldwide, with the countries each one hires in',
    cacheMs: 3 * 3_600_000,
    needs: 'server',
  } as const;

  constructor(private readonly maxQueries = 3) {}

  urls(query: SearchQuery): string[] {
    return query.terms
      .slice(0, this.maxQueries)
      .map((term) => `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(term)}`);
  }

  parse(body: unknown): Job[] {
    if (!isObject(body) || !Array.isArray(body.jobs)) return [];
    return body.jobs.filter(isObject).flatMap((item): Job[] => {
      const id = str(item, 'guid').replace(/^https:\/\/himalayas\.app\/companies\//, '');
      const title = decodeEntities(str(item, 'title'));
      const url = str(item, 'applicationLink');
      if (!id || !title || !url) return [];
      const [postedAt, expiresAt] = [isoDate(num(item, 'pubDate')), isoDate(num(item, 'expiryDate'))];
      const period = str(item, 'salaryPeriod').replace(/^annual(?:ly)?$/, 'yearly');
      const salary = salaryText(num(item, 'minSalary'), num(item, 'maxSalary'), str(item, 'currency'), period);
      const jobType = str(item, 'employmentType').toLowerCase();
      const logo = str(item, 'companyLogo');
      return [
        {
          id: `himalayas:${id}`,
          source: 'himalayas',
          title,
          company: decodeEntities(str(item, 'companyName')),
          url,
          location: strings(item, 'locationRestrictions').join(', ') || 'Worldwide',
          remote: true,
          description: htmlToText(str(item, 'description')) || str(item, 'excerpt'),
          tags: strings(item, 'categories')
            .slice(0, 6)
            .map((tag) => tag.replace(/-/g, ' ')),
          ...(postedAt ? { postedAt } : {}),
          ...(expiresAt ? { expiresAt } : {}),
          ...(salary ? { salary } : {}),
          ...(jobType ? { jobType } : {}),
          ...(logo ? { logo } : {}),
        },
      ];
    });
  }
}
