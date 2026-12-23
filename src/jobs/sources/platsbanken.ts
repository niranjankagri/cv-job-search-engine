/**
 * Platsbanken, the job bank of the Swedish Public Employment Service: every field and trade, mostly on-site in
 * Sweden. Keyword search through `q`, one request per search phrase. API: https://jobsearch.api.jobtechdev.se
 * (free, no key; the ads are CC0). Most ads are in Swedish, which the language rule marks for those who lack it.
 */
import { COUNTRIES } from '../../knowledge/places';
import type { Job } from '../../model/types';
import { isObject, isoDate, str, type Json, type JobSource, type SearchQuery } from './source';

const HOUR = 3_600_000;

/** The ads name countries in Swedish ("Frankrike"); the browser knows those names. */
let swedishNames: Map<string, string> | undefined;
function englishCountry(swedish: string): string {
  if (!swedishNames) {
    const names = new Intl.DisplayNames(['sv'], { type: 'region' });
    swedishNames = new Map(COUNTRIES.map((c) => [names.of(c.code) ?? c.name, c.name]));
  }
  return swedishNames.get(swedish) ?? swedish;
}

const child = (obj: Json, key: string): Json => (isObject(obj[key]) ? obj[key] : {});

export class PlatsbankenSource implements JobSource {
  readonly info = {
    id: 'platsbanken',
    name: 'Platsbanken',
    homepage: 'https://arbetsformedlingen.se/platsbanken/',
    description: 'Every field, on-site in Sweden (public employment service)',
    cacheMs: 2 * HOUR,
  } as const;

  // The API sends whole ads slowly (50 took 8 seconds), so fewer are asked for.
  constructor(private readonly maxQueries = 2) {}

  urls(query: SearchQuery): string[] {
    return query.terms
      .slice(0, this.maxQueries)
      .map((term) => `https://jobsearch.api.jobtechdev.se/search?limit=25&q=${encodeURIComponent(term)}`);
  }

  parse(body: unknown): Job[] {
    if (!isObject(body) || !Array.isArray(body.hits)) return [];
    return body.hits.filter(isObject).flatMap((item): Job[] => {
      const id = str(item, 'id');
      const title = str(item, 'headline');
      const url = str(item, 'webpage_url');
      if (!id || !title || !url) return [];
      const address = child(item, 'workplace_address');
      const country = englishCountry(str(address, 'country') || 'Sverige');
      const city = str(address, 'city') || str(address, 'municipality');
      const expiresAt = isoDate(str(item, 'application_deadline'));
      const postedAt = isoDate(str(item, 'publication_date'));
      const jobType = str(child(item, 'working_hours_type'), 'label');
      return [
        {
          id: `platsbanken:${id}`,
          source: 'platsbanken',
          title,
          company: str(child(item, 'employer'), 'name'),
          url,
          location: [city, country].filter(Boolean).join(', '),
          remote: str(child(item, 'workplace_model'), 'label') === 'Distansarbete',
          description: str(child(item, 'description'), 'text'),
          tags: [str(child(item, 'occupation'), 'label')].filter(Boolean),
          ...(postedAt ? { postedAt } : {}),
          ...(jobType ? { jobType } : {}),
          ...(expiresAt ? { expiresAt } : {}),
        },
      ];
    });
  }
}
