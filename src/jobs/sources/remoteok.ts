/**
 * Remote OK (remote jobs, mostly tech). No keyword search: one request returns the latest postings, which the
 * scorer then ranks. API: https://remoteok.com/api ; the first array item is the legal notice, not a job.
 * Terms: mention Remote OK as the source and link to its posting URL.
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isObject, isoDate, num, salaryText, str, strings, type JobSource } from './source';

const HOUR = 3_600_000;

export class RemoteOkSource implements JobSource {
  readonly info = {
    id: 'remoteok',
    name: 'Remote OK',
    homepage: 'https://remoteok.com',
    description: 'Latest remote jobs, mostly tech',
    cacheMs: 2 * HOUR,
  } as const;

  urls(): string[] {
    return ['https://remoteok.com/api'];
  }

  parse(body: unknown): Job[] {
    if (!Array.isArray(body)) return [];
    return body.filter(isObject).flatMap((item): Job[] => {
      const id = str(item, 'id');
      const title = decodeEntities(str(item, 'position'));
      const url = str(item, 'url');
      if (!id || !title || !url) return []; // also skips the legal notice
      const postedAt = isoDate(str(item, 'date')) ?? isoDate(num(item, 'epoch'));
      const logo = str(item, 'company_logo');
      const salary = salaryText(num(item, 'salary_min'), num(item, 'salary_max'), 'USD', 'yearly');
      return [
        {
          id: `remoteok:${id}`,
          source: 'remoteok',
          title,
          company: decodeEntities(str(item, 'company')),
          url,
          location: decodeEntities(str(item, 'location')) || 'Worldwide',
          remote: true,
          description: htmlToText(str(item, 'description')),
          tags: strings(item, 'tags'),
          ...(postedAt ? { postedAt } : {}),
          ...(salary ? { salary } : {}),
          ...(logo ? { logo } : {}),
        },
      ];
    });
  }
}
