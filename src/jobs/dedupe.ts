/**
 * Shows a vacancy once, without hiding a different one.
 *
 * The same vacancy: the same id, the same posting address, or, on two different boards, the same company and title with
 * places and arrangements that do not contradict each other. Two postings of one board with their own ids are two
 * vacancies ("QA Engineer" twice at one company, in Berlin and in Munich, or for two teams), unless place and text are
 * the same too: then it is an old posting put up again. The newest copy is kept, and the other boards' links go with it.
 */
import { arrangementOf } from '../match/arrangement';
import { parsePlace } from '../match/place';
import type { Job } from '../model/types';

/** Address without what differs between copies: protocol, www, tracking parameters, trailing slash. */
export function canonicalUrl(url: string): string {
  try {
    const { host, pathname, searchParams } = new URL(url);
    const kept = [...searchParams]
      .filter(([key]) => !/^(?:utm_\w+|ref|referrer|source|src|gh_src|fbclid|gclid)$/i.test(key))
      .map(([key, value]) => `${key}=${value}`)
      .sort();
    return `${host.replace(/^www\./, '')}${pathname.replace(/\/+$/, '')}${kept.length ? `?${kept.join('&')}` : ''}`.toLowerCase();
  } catch {
    return url;
  }
}

const letters = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** "Senior QA Engineer (m/w/d) - Remote" and "Senior QA Engineer" are the same title. */
const titleKey = (title: string): string =>
  title
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:remote|hybrid|on-?site|m\/w\/d|all genders)\b/gi, ' ')
    .toLowerCase()
    .replace(/\bsr\b/g, 'senior')
    .replace(/\bjr\b/g, 'junior')
    // "QA Engineer, Senior" is "Senior QA Engineer": the order of the words does not matter.
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter(Boolean)
    .sort()
    .join(' ');

/** "Isar Mobility GmbH" and "Isar Mobility" are the same company. */
const companyKey = (company: string): string =>
  letters(
    company.replace(/\b(?:gmbh|ag|inc|llc|ltd|limited|corp|corporation|ab|a\/s|bv|b\.v\.|se|plc|pvt|co)\b\.?/gi, ' '),
  );

function samePlace(a: Job, b: Job): boolean {
  const [x, y] = [parsePlace(a.location), parsePlace(b.location)];
  if (x.city && y.city) return x.city === y.city;
  if (x.countries.size > 0 && y.countries.size > 0) return [...x.countries].some((code) => y.countries.has(code));
  return true;
}

const wordsOf = (text: string): Set<string> => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
/** Reposts change a detail or two (0.97 and more of the words are shared); ads for two teams share far less. */
const REPOST = 0.95;
/** A short text says too little to call two of them the same. */
const LONG_TEXT = 100;

function sameText(a: string, b: string): boolean {
  if (a === b) return true;
  const [x, y] = [wordsOf(a), wordsOf(b)];
  if (Math.min(x.size, y.size) < LONG_TEXT) return false;
  const shared = [...x].filter((word) => y.has(word)).length;
  return shared / (x.size + y.size - shared) >= REPOST;
}

const sameVacancy = (a: Job, b: Job): boolean =>
  a.source === b.source
    ? a.title === b.title && a.location === b.location && sameText(a.description, b.description)
    : arrangementOf(a).kind === arrangementOf(b).kind && samePlace(a, b);

/** Some boards give only the facts or the first lines: then the copy with the text is worth more than the newer one. */
const saysLittle = (one: Job, than: Job): boolean =>
  one.description.length < 300 && than.description.length > 3 * one.description.length;

function merge(a: Job, b: Job): Job {
  const [newer, older] = (b.postedAt ?? '') > (a.postedAt ?? '') ? [b, a] : [a, b];
  const [best, other] = saysLittle(newer, older) ? [older, newer] : [newer, older];
  const kept = newer.postedAt ? { ...best, postedAt: newer.postedAt } : best;
  const links = [
    ...(kept.alternates ?? []),
    ...(other.alternates ?? []),
    { source: other.source, url: other.url },
  ].filter((link, i, all) => link.source !== kept.source && all.findIndex((l) => l.url === link.url) === i);
  return links.length > 0 ? { ...kept, alternates: links } : kept;
}

export function dedupe(jobs: readonly Job[]): Job[] {
  const result: Job[] = [];
  const byIdentity = new Map<string, number>();
  const byName = new Map<string, number[]>();
  for (const job of jobs) {
    const identities = [`id:${job.id}`, `url:${canonicalUrl(job.url)}`];
    const name = `${companyKey(job.company)}|${titleKey(job.title)}`;
    const known = identities.map((key) => byIdentity.get(key)).find((at) => at !== undefined);
    // Without a company, equal titles prove nothing.
    const candidates = companyKey(job.company) ? (byName.get(name) ?? []) : [];
    const at =
      known ??
      candidates.find((i) => {
        const other = result[i];
        // A copy already merged from this board means that this one is another vacancy.
        return (
          other &&
          sameVacancy(other, job) &&
          (other.source === job.source || !other.alternates?.some((link) => link.source === job.source))
        );
      });
    const existing = at === undefined ? undefined : result[at];
    const index = existing && at !== undefined ? at : result.length;
    result[index] = existing ? merge(existing, job) : job;
    for (const key of identities) byIdentity.set(key, index);
    if (!candidates.includes(index)) byName.set(name, [...(byName.get(name) ?? []), index]);
  }
  return result;
}
