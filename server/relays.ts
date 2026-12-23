/**
 * The services this server asks on behalf of the page. It is no open proxy: an address must fit one of these relays,
 * which builds the real request itself from the few parts it checked. Everything else is refused.
 */
import type { HttpClient } from '../src/jobs/http';
import { isObject, str, type Json } from '../src/jobs/sources/source';
import type { Config } from './config';

type Ask = (http: HttpClient) => Promise<unknown>;
type Relay = (url: URL, config: Config) => Ask | undefined;

/** Postings to read in full per search: these systems want one request for each, and limit how many. */
const MAX_DETAILS = 10;
const AT_ONCE = 3;

/** Search words from the address: short, and never empty by accident. */
const words = (url: URL, name: string): string => (url.searchParams.get(name) ?? '').trim().slice(0, 100);

const list = (body: unknown, key: string): Json[] => {
  const items = isObject(body) ? body[key] : undefined;
  return Array.isArray(items) ? items.filter(isObject) : [];
};

/** Reads the postings a few at a time. One that fails is left out; when all fail, so does the search. */
async function details(addresses: readonly string[], http: HttpClient): Promise<unknown[]> {
  const waiting = addresses.slice(0, MAX_DETAILS);
  const total = waiting.length;
  const found: unknown[] = [];
  let failure: unknown;
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      try {
        found.push(await http(next));
      } catch (error) {
        failure = error;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (total > 0 && found.length === 0) throw failure;
  return found;
}

const himalayas: Relay = (url) => {
  if (url.host !== 'himalayas.app' || url.pathname !== '/jobs/api/search') return undefined;
  const search = new URLSearchParams({ q: words(url, 'q') });
  return (http) => http(`https://himalayas.app/jobs/api/search?${search}`);
};

const workingNomads: Relay = (url) =>
  url.host === 'www.workingnomads.com' && url.pathname === '/api/exposed_jobs/'
    ? (http) => http('https://www.workingnomads.com/api/exposed_jobs/')
    : undefined;

const adzuna: Relay = (url, { adzuna: account }) => {
  const country = /^\/v1\/api\/jobs\/([a-z]{2})\/search\/1$/.exec(url.pathname)?.[1];
  if (url.host !== 'api.adzuna.com' || !country || !account) return undefined;
  const search = new URLSearchParams({
    app_id: account.id,
    app_key: account.key,
    results_per_page: '50',
    max_days_old: '45',
    what: words(url, 'what'),
    ...(words(url, 'where') ? { where: words(url, 'where') } : {}),
  });
  return async (http) => {
    const body = await http(`https://api.adzuna.com/v1/api/jobs/${country}/search/1?${search}`);
    return { country, results: list(body, 'results') };
  };
};

const smartRecruiters: Relay = (url) => {
  const company = /^\/v1\/companies\/([\w-]+)\/postings$/.exec(url.pathname)?.[1];
  if (url.host !== 'api.smartrecruiters.com' || !company) return undefined;
  const postings = `https://api.smartrecruiters.com/v1/companies/${company}/postings`;
  const search = new URLSearchParams({ limit: String(MAX_DETAILS), q: words(url, 'q') });
  return async (http) => {
    const found = list(await http(`${postings}?${search}`), 'content').map((item) => str(item, 'id'));
    const full = await details(
      found.filter((id) => /^[\w-]+$/.test(id)).map((id) => `${postings}/${id}`),
      http,
    );
    // Also in there, and nobody's business here: the name and picture of the recruiter.
    return { content: full.filter(isObject).map(({ creator: _creator, ...job }) => job) };
  };
};

const workday: Relay = (url) => {
  const tenant = /^([\w-]+)\.wd\d+\.myworkdayjobs\.com$/.exec(url.host)?.[1];
  const [, owner, site] = /^\/wday\/cxs\/([\w-]+)\/([\w-]+)\/jobs$/.exec(url.pathname) ?? [];
  if (!tenant || owner !== tenant || !site) return undefined;
  const base = `https://${url.host}/wday/cxs/${tenant}/${site}`;
  return async (http) => {
    const body = { appliedFacets: {}, limit: 20, offset: 0, searchText: words(url, 'searchText') };
    const found = list(await http(`${base}/jobs`, { body }), 'jobPostings');
    const addresses = found
      .map((item) => new URL(`${base}${str(item, 'externalPath')}`).href)
      .filter((address) => address.startsWith(`${base}/job/`));
    const full = await details(addresses, http);
    return {
      jobs: full.flatMap((item) => (isObject(item) && isObject(item.jobPostingInfo) ? [item.jobPostingInfo] : [])),
    };
  };
};

const RELAYS: readonly Relay[] = [himalayas, workingNomads, adzuna, smartRecruiters, workday];

/** How to answer for this address, or undefined when it is none of the known services. */
export function relayFor(address: string, config: Config): Ask | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return undefined;
  for (const relay of RELAYS) {
    const ask = relay(url, config);
    if (ask) return ask;
  }
  return undefined;
}
