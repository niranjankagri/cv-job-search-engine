/**
 * Links that open a ready-made search on the big job sites (LinkedIn, Indeed, Google, the leading national board).
 *
 * Those sites have no API a web page may call, so the app cannot rank their jobs. It can save the typing: each link
 * carries the role and the place from the profile, nothing else from the CV, and only when the user opens it.
 */
import { cityMatcher } from '../knowledge';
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

/** Boards for remote work that a page may not search itself, but that take the search in their address. */
const REMOTE_BOARDS: ReadonlyArray<readonly [name: string, url: (role: string) => string]> = [
  ['DailyRemote', (role) => `https://dailyremote.com/remote-jobs?${new URLSearchParams({ search: role })}`],
  ['EU Remote Jobs', (role) => `https://euremotejobs.com/jobs/?${new URLSearchParams({ search_keywords: role })}`],
  ['Jobspresso', (role) => `https://jobspresso.co/remote-work/?${new URLSearchParams({ search_keywords: role })}`],
];

/** Boards that do neither: Google searches their pages. */
const VIA_GOOGLE: ReadonlyArray<readonly [name: string, site: string, country?: string]> = [
  ['Himalayas', 'himalayas.app/companies'],
  ['Working Nomads', 'workingnomads.com/jobs'],
  ['Remote Rocketship', 'remoterocketship.com'],
  ['Wellfound', 'wellfound.com/jobs'],
  ['Jobgether', 'jobgether.com/offer'],
  ['Cutshort', 'cutshort.io/job', 'IN'],
];

/** Where to search: the person's home, a place they want to move to, or remote. */
export interface SearchPlace {
  readonly label: string;
  readonly countryCode?: string;
  readonly city?: string;
  readonly remote: boolean;
}

const countryName = (code: string | undefined): string => (code ? (countryByCode(code)?.name ?? code) : '');

/**
 * The places worth searching, most wanted first. Someone who wants to move is sent to the target countries (with the
 * target cities in them), not to where they live now.
 */
export function searchPlaces({ city, countryCode, preference }: Profile): SearchPlace[] {
  const { remote, onsite, hybrid, relocate, targetCountries = [], targetCities = [] } = preference;
  const cityCountry = (name: string) => cityMatcher().find(name)[0]?.name.split('|')[1];
  const targets: SearchPlace[] = !relocate
    ? []
    : [
        ...targetCities.map((name) => {
          const code = cityCountry(name);
          return {
            label: [name, countryName(code)].filter(Boolean).join(', '),
            city: name,
            remote: false,
            ...(code ? { countryCode: code } : {}),
          };
        }),
        ...targetCountries.map((code) => ({ label: countryName(code), countryCode: code, remote: false })),
      ];
  const home = { ...(countryCode ? { countryCode } : {}) };
  const here = [city, countryName(countryCode)].filter(Boolean).join(', ');
  const local =
    onsite || hybrid ? [{ label: here || 'Anywhere', ...home, ...(city ? { city } : {}), remote: false }] : [];
  const fromHome = remote
    ? [{ label: `Remote${countryCode ? `, ${countryName(countryCode)}` : ''}`, ...home, remote: true }]
    : [];
  const places = [...targets, ...local, ...fromHome];
  return places.length > 0 ? places : [{ label: here || 'Anywhere', ...home, remote: false }];
}

export function webSearches(
  profile: Profile,
  title = profile.titles[0] ?? profile.headline,
  where: SearchPlace | undefined = searchPlaces(profile)[0],
): WebSearch[] {
  const role = rolePhrase(title);
  if (!role || !where) return [];
  const { countryCode, remote: remoteOnly } = where;
  const city = where.city ?? '';
  const country = countryName(countryCode);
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
      url: `https://${INDEED[countryCode ?? ''] ?? 'www'}.indeed.com/jobs?${new URLSearchParams({ q: role, l: remoteOnly ? 'Remote' : city || (INDEED[countryCode ?? ''] ? '' : country) })}`,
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
  if (remoteOnly) {
    searches.push(
      ...REMOTE_BOARDS.map(([name, address]) => ({ name, hint: 'remote jobs', url: address(role) })),
      ...VIA_GOOGLE.filter(([, , only]) => !only || only === countryCode).map(([name, site]) => ({
        name,
        hint: 'its jobs, found through Google',
        url: google(`"${role}" site:${site}`),
      })),
    );
  }
  const national = NATIONAL[countryCode ?? ''];
  if (national)
    searches.push({
      name: national[0],
      hint: `the big one in ${country}`,
      url: national[1](role, remoteOnly ? '' : city),
    });
  return searches;
}
