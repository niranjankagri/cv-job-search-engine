/**
 * Response cache in front of the HttpClient (decorator).
 *
 * The boards are free and ask not to be hammered (Remotive: a few calls a day are plenty, its data is delayed
 * anyway). Changing the profile and searching again should not call them again, so every response is kept for a while,
 * per URL: in memory while the page is open, and in the browser's storage for the next visit. In the browser that is
 * IndexedDB (storage/indexed-db.ts), which holds far more than the 5 MB of localStorage; a full storage only means
 * asking again after a reload, never a failed search.
 */
import type { Table } from '../storage/indexed-db';
import type { HttpClient } from './http';

/** The part of the Web Storage API the app needs; tests pass an in-memory version. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
}

export interface CacheEntry {
  readonly savedAt: number;
  readonly body: unknown;
}

/** Where responses are kept between visits. */
export interface ResponseCache {
  get(url: string): Promise<CacheEntry | undefined>;
  set(url: string, entry: CacheEntry): Promise<void>;
  clear(): Promise<void>;
}

const PREFIX = 'cvjse:cache:';

/** Responses in a KeyValueStore: for tests, and when the browser has no IndexedDB. */
export const keyValueCache = (store: KeyValueStore): ResponseCache => ({
  get: async (url) => {
    try {
      const raw = store.getItem(PREFIX + url);
      return raw ? (JSON.parse(raw) as CacheEntry) : undefined;
    } catch {
      return undefined; // Unreadable entry: fetched again and overwritten.
    }
  },
  set: async (url, entry) => store.setItem(PREFIX + url, JSON.stringify(entry)),
  clear: async () => clearCache(store),
});

/** Answers older than this are not even worth showing as "from an earlier visit". */
const MAX_AGE = 7 * 86_400_000;

/** Responses in the browser's database, which has room for them; old ones are swept out at the start. */
export function tableCache(table: Table<CacheEntry>, now: () => number = Date.now): ResponseCache {
  void table.removeWhere((entry) => !(now() - entry.savedAt < MAX_AGE)).catch(() => undefined);
  return {
    get: (url) => table.get(url),
    // A full disk costs a cached answer, not the search.
    set: (url, entry) => table.set(url, entry).catch(() => undefined),
    clear: () => table.clear(),
  };
}

/** Where an answer came from, for the page: "from 14:05" or "just now". */
export interface AnswerInfo {
  readonly savedAt: number;
  readonly cached: boolean;
  /** The service failed with this message; the answer is the last one it gave. */
  readonly failed?: string;
}

export interface CacheOptions {
  readonly onAnswer?: (url: string, info: AnswerInfo) => void;
  /** When a service fails, its last answer is used if it is not older than this. */
  readonly rescueMs?: number;
}

export class NotCachedError extends Error {
  constructor() {
    super('Not in the cache');
    this.name = 'NotCachedError';
  }
}

export function cachedClient(
  inner: HttpClient,
  store: KeyValueStore | ResponseCache,
  ttlFor: (url: string) => number,
  now: () => number = Date.now,
  { onAnswer, rescueMs = 0 }: CacheOptions = {},
): HttpClient {
  const cache = 'getItem' in store ? keyValueCache(store) : store;
  const memory = new Map<string, CacheEntry>();
  return async (url, options) => {
    if (!options?.fresh) {
      const entry = memory.get(url) ?? (await cache.get(url).catch(() => undefined));
      if (entry && now() - entry.savedAt < ttlFor(url)) {
        memory.set(url, entry);
        onAnswer?.(url, { savedAt: entry.savedAt, cached: true });
        return entry.body;
      }
    }
    let body: unknown;
    try {
      body = await inner(url, options);
    } catch (error) {
      const last = memory.get(url) ?? (await cache.get(url).catch(() => undefined));
      if (options?.signal?.aborted || !last || now() - last.savedAt >= rescueMs) throw error;
      const failed = error instanceof Error ? error.message : String(error);
      onAnswer?.(url, { savedAt: last.savedAt, cached: true, failed });
      return last.body;
    }
    const entry: CacheEntry = { savedAt: now(), body };
    memory.set(url, entry);
    onAnswer?.(url, { savedAt: entry.savedAt, cached: false });
    // Storage full: make room for next time, this search still gets its data.
    await cache.set(url, entry).catch(() => cache.clear().catch(() => undefined));
    return body;
  };
}

/** Removes every cached response (not the profile or saved jobs). */
export function clearCache(store: KeyValueStore): void {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
}

/** In-memory KeyValueStore: for tests, and as a fallback when localStorage is blocked (private mode). */
export class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  get length(): number {
    return this.map.size;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
}
