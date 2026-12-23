/**
 * Working Nomads (remote jobs, chosen by hand). One feed with its newest jobs; asked through the app's server, because
 * it allows no calls from web pages. Feed: https://www.workingnomads.com/api/exposed_jobs/ (free, no key).
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isObject, isoDate, str, type JobSource } from './source';

export class WorkingNomadsSource implements JobSource {
  readonly info = {
    id: 'workingnomads',
    name: 'Working Nomads',
    homepage: 'https://www.workingnomads.com/jobs',
    description: 'A short list of new remote jobs, mostly digital work',
    cacheMs: 3 * 3_600_000,
    needs: 'server',
  } as const;

  urls(): string[] {
    return ['https://www.workingnomads.com/api/exposed_jobs/'];
  }

  parse(body: unknown): Job[] {
    if (!Array.isArray(body)) return [];
    return body.filter(isObject).flatMap((item): Job[] => {
      const url = str(item, 'url');
      const title = decodeEntities(str(item, 'title'));
      const id = /(\d+)\/?$/.exec(url)?.[1];
      if (!id || !title) return [];
      const postedAt = isoDate(str(item, 'pub_date'));
      return [
        {
          id: `workingnomads:${id}`,
          source: 'workingnomads',
          title,
          company: decodeEntities(str(item, 'company_name')),
          url,
          location: decodeEntities(str(item, 'location')) || 'Remote',
          remote: true,
          description: htmlToText(str(item, 'description')),
          tags: [str(item, 'category_name'), ...str(item, 'tags').split(',')].map((t) => t.trim()).filter(Boolean),
          ...(postedAt ? { postedAt } : {}),
        },
      ];
    });
  }
}
