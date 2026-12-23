/**
 * Links that open a ready-made search on the big job sites (LinkedIn, Indeed, Google, the leading national board).
 *
 * Those sites have no API a web page may call, so the app cannot rank their jobs. It can save the typing: each link
 * carries the role and the place from the profile, nothing else from the CV, and only when the user opens it.
 */
import { countryByCode } from '../knowledge/places';
import type { Profile } from '../model/types';
import { rolePhrase } from './query-builder';

export interface WebSearch {
  readonly name: string;
  readonly hint: string;
  readonly url: string;
}

/** Countries with their own Indeed site; the others use the international one. */
const INDEED: Readonly<Record<string, string>> = {
  GB: 'uk',
  DE: 'de',
  FR: 'fr',
  NL: 'nl',
  ES: 'es',
  IT: 'it',
  PT: 'pt',
  BE: 'be',
  AT: 'at',
  CH: 'ch',
  IE: 'ie',
  SE: 'se',
  DK: 'dk',
  NO: 'no',
  FI: 'fi',
  PL: 'pl',
  IN: 'in',
  AU: 'au',
  NZ: 'nz',
  SG: 'sg',
  CA: 'ca',
  MX: 'mx',
  BR: 'br',
  AE: 'ae',
  ZA: 'za',
  JP: 'jp',
};

const slug = (text: string): string =>
  encodeURIComponent(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, ''),
  );

/** The leading national job site of a country, where it takes the search in its address. */
const NATIONAL: Readonly<Record<string, readonly [name: string, url: (role: string, city: string) => string]>> = {
  IN: ['Naukri', (role, city) => `https://www.naukri.com/${slug(role)}-jobs${city ? `-in-${slug(city)}` : ''}`],
  DE: [
    'Bundesagentur für Arbeit',
    (role, city) => `https://www.arbeitsagentur.de/jobsuche/suche?${new URLSearchParams({ was: role, wo: city })}`,
  ],
  DK: ['Jobindex', (role) => `https://www.jobindex.dk/jobsoegning?${new URLSearchParams({ q: role })}`],
  GB: ['Reed', (role, city) => `https://www.reed.co.uk/jobs/${slug(role)}-jobs${city ? `-in-${slug(city)}` : ''}`],
  NO: ['FINN', (role) => `https://www.finn.no/job/search?${new URLSearchParams({ q: role })}`],
};

/** Hiring systems that host the career pages of thousands of companies. */
const CAREER_SITES = [
  'boards.greenhouse.io',
  'jobs.lever.co',
  'jobs.ashbyhq.com',
  'jobs.smartrecruiters.com',
  'myworkdayjobs.com',
];

export function webSearches(profile: Profile, title = profile.titles[0] ?? profile.headline): WebSearch[] {
  const role = rolePhrase(title);
  if (!role) return [];
  const { countryCode, preference } = profile;
  const city = profile.city ?? '';
  const country = countryCode ? (countryByCode(countryCode)?.name ?? '') : '';
  const remoteOnly = preference.remote && !preference.onsite;
  const place = remoteOnly ? country : [city, country].filter(Boolean).join(', ');
  const google = (q: string, extra: Record<string, string> = {}) =>
    `https://www.google.com/search?${new URLSearchParams({ q, ...extra })}`;

  const searches: WebSearch[] = [
    {
      name: 'LinkedIn',
      hint: 'posted in the last month',
      url: `https://www.linkedin.com/jobs/search/?${new URLSearchParams({
        keywords: role,
        ...(place ? { location: place } : {}),
        ...(remoteOnly ? { f_WT: '2' } : {}),
        f_TPR: 'r2592000',
      })}`,
    },
    {
      name: 'Indeed',
      hint: country || 'worldwide',
      url: `https://${INDEED[countryCode ?? ''] ?? 'www'}.indeed.com/jobs?${new URLSearchParams({ q: role, l: remoteOnly ? 'Remote' : city })}`,
    },
    {
      name: 'Google Jobs',
      hint: 'many job sites at once',
      url: google([remoteOnly ? 'remote' : '', role, 'jobs', place ? `in ${place}` : ''].filter(Boolean).join(' '), {
        udm: '8',
      }),
    },
    {
      name: 'Company career pages',
      hint: 'jobs on the employers\u2019 own pages',
      url: google(
        `"${role}" ${remoteOnly ? 'remote ' : ''}${country} (${CAREER_SITES.map((s) => `site:${s}`).join(' OR ')})`,
      ),
    },
  ];
  const national = NATIONAL[countryCode ?? ''];
  if (national)
    searches.push({
      name: national[0],
      hint: `the big one in ${country}`,
      url: national[1](role, remoteOnly ? '' : city),
    });
  return searches;
}
