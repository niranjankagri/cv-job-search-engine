/**
 * Adzuna collects ads from very many job sites and employers in 19 countries. It is the lawful way to reach much of what
 * LinkedIn and Indeed show, whose own jobs no program may collect. Needs a free key (https://developer.adzuna.com),
 * which stays on the app's server; the server adds it, and the country, to the answer.
 * Terms: "Adzuna" with a link on every ad (ui/components/job-card.ts); salaries it only estimated are left out.
 * It gives the beginning of a description only, so its jobs are scored on less.
 */
import type { Job } from '../../model/types';
import { htmlToText } from '../html';
import { isObject, isoDate, num, salaryText, str, type JobSource, type SearchQuery } from './source';

/** Countries it covers, with the currency of their salaries. */
const CURRENCY: Readonly<Record<string, string>> = {
  gb: 'GBP',
  us: 'USD',
  at: 'EUR',
  au: 'AUD',
  be: 'EUR',
  br: 'BRL',
  ca: 'CAD',
  ch: 'CHF',
  de: 'EUR',
  es: 'EUR',
  fr: 'EUR',
  in: 'INR',
  it: 'EUR',
  mx: 'MXN',
  nl: 'EUR',
  nz: 'NZD',
  pl: 'PLN',
  sg: 'SGD',
  za: 'ZAR',
};

export class AdzunaSource implements JobSource {
  readonly info = {
    id: 'adzuna',
    name: 'Adzuna',
    homepage: 'https://www.adzuna.com',
    description: 'Ads from many job sites in 19 countries, for your country and the ones you would move to',
    cacheMs: 6 * 3_600_000,
    needs: 'key',
  } as const;

  constructor(
    private readonly maxPlaces = 3,
    private readonly maxTerms = 2,
  ) {}

  urls({ terms, places = [] }: SearchQuery): string[] {
    const covered = places.filter((place) => (place.countryCode ?? '').toLowerCase() in CURRENCY);
    const urls = covered.slice(0, this.maxPlaces).flatMap(({ countryCode = '', city, remote }) =>
      terms.slice(0, this.maxTerms).map((term) => {
        const search = new URLSearchParams({ what: remote ? `${term} remote` : term });
        if (city && !remote) search.set('where', city);
        return `https://api.adzuna.com/v1/api/jobs/${countryCode.toLowerCase()}/search/1?${search}`;
      }),
    );
    return [...new Set(urls)];
  }

  parse(body: unknown): Job[] {
    if (!isObject(body) || !Array.isArray(body.results)) return [];
    const country = str(body, 'country');
    return body.results.filter(isObject).flatMap((item): Job[] => {
      const [id, title, url] = [str(item, 'id'), htmlToText(str(item, 'title')), str(item, 'redirect_url')];
      if (!id || !title || !url) return [];
      const description = htmlToText(str(item, 'description'));
      const postedAt = isoDate(str(item, 'created'));
      const salary =
        str(item, 'salary_is_predicted') === '1'
          ? undefined
          : salaryText(num(item, 'salary_min'), num(item, 'salary_max'), CURRENCY[country], 'yearly');
      const jobType = [str(item, 'contract_time'), str(item, 'contract_type')]
        .filter(Boolean)
        .join(', ')
        .replace(/_/g, ' ');
      return [
        {
          id: `adzuna:${id}`,
          source: 'adzuna',
          title,
          company: isObject(item.company) ? str(item.company, 'display_name') : '',
          url,
          location: isObject(item.location) ? str(item.location, 'display_name') : '',
          remote: /\b(?:remote|home[- ]?office)\b/i.test(title),
          description,
          tags: isObject(item.category) ? [str(item.category, 'label')].filter(Boolean) : [],
          ...(country ? { countryHint: country.toUpperCase() } : {}),
          ...(postedAt ? { postedAt } : {}),
          ...(salary ? { salary } : {}),
          ...(jobType ? { jobType } : {}),
        },
      ];
    });
  }
}
