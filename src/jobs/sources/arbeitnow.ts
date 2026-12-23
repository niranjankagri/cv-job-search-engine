/**
 * Arbeitnow (on-site, hybrid and remote): one site for Europe, most of it Germany, and one for the United Kingdom,
 * with the same API. No keyword search: the newest pages are fetched and ranked by the scorer.
 * API: https://www.arbeitnow.com/api/job-board-api?page=N (300 a page; the UK site has 100).
 * Terms: free public API, link back to the site.
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isObject, isoDate, num, str, strings, type JobSource, type SourceInfo } from './source';

const HOUR = 3_600_000;

/** One of the Arbeitnow sites. */
export interface ArbeitnowSite {
  readonly info: SourceInfo;
  /** Country of its jobs when the location names only a town. */
  readonly countryHint: string;
}

export const ARBEITNOW_EUROPE: ArbeitnowSite = {
  info: {
    id: 'arbeitnow',
    name: 'Arbeitnow',
    homepage: 'https://www.arbeitnow.com',
    description: 'Jobs in Europe (mostly Germany), on-site and remote',
    cacheMs: 1 * HOUR,
  },
  countryHint: 'DE',
};

export const ARBEITNOW_UK: ArbeitnowSite = {
  info: {
    id: 'arbeitnow-uk',
    name: 'Arbeitnow UK',
    homepage: 'https://www.arbeitnow.co.uk',
    description: 'Jobs in the United Kingdom, on-site and remote',
    cacheMs: 1 * HOUR,
  },
  countryHint: 'GB',
};

export class ArbeitnowSource implements JobSource {
  readonly info: SourceInfo;

  constructor(
    private readonly site: ArbeitnowSite = ARBEITNOW_EUROPE,
    private readonly pages = 2,
  ) {
    this.info = site.info;
  }

  urls(): string[] {
    return Array.from({ length: this.pages }, (_, i) => `${this.info.homepage}/api/job-board-api?page=${i + 1}`);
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
          id: `${this.info.id}:${slug}`,
          source: this.info.id,
          title,
          company: decodeEntities(str(item, 'company_name')),
          url,
          location: decodeEntities(str(item, 'location')),
          remote: item.remote === true,
          description: htmlToText(str(item, 'description')),
          tags: strings(item, 'tags'),
          countryHint: this.site.countryHint,
          ...(postedAt ? { postedAt } : {}),
          ...(jobType ? { jobType } : {}),
        },
      ];
    });
  }
}
