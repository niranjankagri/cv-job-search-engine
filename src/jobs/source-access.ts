/**
 * How each job site is reached, and why. Only documented interfaces that a site offers for this are used; a site
 * without one is opened with a ready-made search instead. Checked against the sites on 24 Dec 2026.
 */
import { SOURCE_INFO } from './source-factory';
import { COMPANY_PLATFORMS } from './sources/company-boards';

export const ACCESS_LABEL = {
  browser: 'Direct browser API',
  server: 'Server-assisted API',
  feed: 'RSS feed',
  link: 'External prefilled search link',
  unsupported: 'Unsupported',
} as const;
export type Access = keyof typeof ACCESS_LABEL;

export interface SiteAccess {
  readonly name: string;
  readonly access: Access;
  readonly why: string;
}

const FEEDS: readonly string[] = ['We Work Remotely'];
const NEEDS = {
  server: 'Public, but closed to web pages: asked by the optional server',
  key: 'Needs a free key, which only the optional server can keep secret',
} as const;

const searched = [...SOURCE_INFO, ...Object.values(COMPANY_PLATFORMS)].map(({ name, needs }): SiteAccess => {
  if (needs) return { name, access: 'server', why: NEEDS[needs] };
  return FEEDS.includes(name)
    ? { name, access: 'feed', why: 'Public feed, open to web pages' }
    : { name, access: 'browser', why: 'Public interface, open to web pages' };
});

const link = (name: string, why: string): SiteAccess => ({ name, access: 'link', why });

export const SITE_ACCESS: readonly SiteAccess[] = [
  ...searched,
  link('LinkedIn', 'Its terms forbid programs to collect jobs'),
  link('Indeed', 'No open job search interface; its terms forbid collecting jobs'),
  link('Google Jobs', 'No interface for searching jobs'),
  link('Wellfound', 'No public interface'),
  link('Jobgether', 'Documents an interface, but its protection turns servers away and pages may not call it'),
  link('Cutshort', 'No public interface'),
  link('DailyRemote', 'No public interface or feed'),
  link('Jobspresso', 'Has a feed, but asks programs not to search it'),
  link('EU Remote Jobs', 'Its feed and interface are closed'),
  link('Remote Rocketship', 'Its interface is for paying subscribers only'),
  {
    name: 'Other company career systems',
    access: 'unsupported',
    why: 'For example Personio, Teamtailor, BambooHR: paste the job description to work with such a job',
  },
];
