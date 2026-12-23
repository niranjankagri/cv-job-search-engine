/**
 * What every job board adapter provides, and small helpers for reading untyped JSON.
 *
 * A board's response is `unknown` until an adapter has read it field by field: a board that renames or drops a
 * field gives jobs with empty values (and a failing weekly live contract test), never a crash in the page.
 */
import type { Job, SourceId } from '../../model/types';
import type { HttpClient, HttpOptions } from '../http';

export interface SearchQuery {
  /** Search phrases, most relevant first (titles, then top skills). Boards with keyword search use the first few. */
  readonly terms: readonly string[];
  /** Where to look, most wanted first, for boards that search one country at a time. */
  readonly places?: readonly { readonly countryCode?: string; readonly city?: string; readonly remote: boolean }[];
}

export interface SourceInfo {
  readonly id: SourceId;
  readonly name: string;
  /** Link shown in the credits: every board asks to be named and linked. */
  readonly homepage: string;
  readonly description: string;
  /** How long a response may be reused, in milliseconds. */
  readonly cacheMs: number;
  /** Can only be asked through the app's server; 'key': and only when that has a key for it. */
  readonly needs?: 'server' | 'key';
}

export interface JobSource {
  readonly info: SourceInfo;
  /** URLs this query will request (also what the cache and the tests key on). */
  urls(query: SearchQuery): string[];
  /** Turns one response into jobs. Unknown or broken items are skipped. */
  parse(body: unknown): Job[];
}

/** Fetches every URL of the query and parses the responses. */
export async function fetchJobs(
  source: JobSource,
  query: SearchQuery,
  http: HttpClient,
  options?: HttpOptions,
): Promise<Job[]> {
  const bodies = await Promise.all(source.urls(query).map((url) => http(url, options)));
  return bodies.flatMap((body) => source.parse(body));
}

// ---- Reading untyped JSON ----

export type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A string field, trimmed; numbers are turned into strings (ids). */
export function str(obj: Json, key: string): string {
  const value = obj[key];
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

export function num(obj: Json, key: string): number | undefined {
  const value = obj[key];
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** A list of strings (other items dropped). */
export function strings(obj: Json, key: string): string[] {
  const value = obj[key];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').map((v) => v.trim()) : [];
}

/** ISO date-time, or undefined for a missing or invalid date. */
export function isoDate(value: string | number | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** "45000-60000 USD per year" style text from the parts a board gives; undefined when there is nothing. */
export function salaryText(min?: number, max?: number, currency = '', period = ''): string | undefined {
  const fmt = (n: number) => n.toLocaleString('en-US');
  const range = min && max && max !== min ? `${fmt(min)}-${fmt(max)}` : min || max ? fmt((min || max) as number) : '';
  if (!range) return undefined;
  return [range, currency, period ? `per ${period.replace(/ly$/, '').replace(/^dai$/, 'day')}` : '']
    .filter(Boolean)
    .join(' ');
}
