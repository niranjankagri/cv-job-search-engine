/** Reads the files in tests/fixtures and public/samples. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

export const sampleCv = (name: 'software-tester' | 'nurse' | 'marketing-manager'): string =>
  readFileSync(`${root}public/samples/${name}.txt`, 'utf8');

/** Host of each board's API -> its recorded answer in tests/fixtures/api. */
const API_HOSTS = {
  'remotive.com': 'remotive',
  'jobicy.com': 'jobicy',
  'remoteok.com': 'remoteok',
  'remotejobs.org': 'remotejobs',
  'weworkremotely.com': 'weworkremotely',
  'www.arbeitnow.com': 'arbeitnow',
  'www.arbeitnow.co.uk': 'arbeitnow-uk',
  'jobsearch.api.jobtechdev.se': 'platsbanken',
  'boards-api.greenhouse.io': 'greenhouse',
  'api.ashbyhq.com': 'ashby',
  'api.lever.co': 'lever',
  'clinicnoord.recruitee.com': 'recruitee',
  'himalayas.app': 'himalayas',
  'www.workingnomads.com': 'workingnomads',
  'api.adzuna.com': 'adzuna',
  'apply.workable.com': 'workable',
  'api.smartrecruiters.com': 'smartrecruiters',
  'ledgerly.wd5.myworkdayjobs.com': 'workday',
} as const;

/** The recorded answer for any board URL. */
export function fixtureForUrl(url: string): unknown {
  const name = API_HOSTS[new URL(url).host as keyof typeof API_HOSTS];
  if (!name) throw new Error(`No fixture for ${url}`);
  return apiFixture(name);
}

export function apiFixture(name: (typeof API_HOSTS)[keyof typeof API_HOSTS]): unknown {
  if (name === 'weworkremotely') return readFileSync(`${root}tests/fixtures/api/${name}.xml`, 'utf8');
  return JSON.parse(readFileSync(`${root}tests/fixtures/api/${name}.json`, 'utf8'));
}

export const binaryFixture = (file: string): Uint8Array =>
  new Uint8Array(readFileSync(`${root}tests/fixtures/${file}`));
