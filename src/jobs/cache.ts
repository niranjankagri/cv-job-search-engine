/**
 * Response cache in front of the HttpClient.
 *
 * The boards are free and ask not to be hammered (Remotive: a few calls a day are plenty, its data is delayed
 * anyway). Changing the profile and searching again should not call them again, so every response is kept in
 * localStorage for a while, per URL, and in memory while the page is open: browsers give a site about 5 MB, less than
 * a search over all boards can bring. A full storage only means asking again after a reload, never a failed search.
 */
import type { HttpClient } from './http';

/** The part of the Web Storage API the cache needs; tests pass an in-memory version. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
}

const PREFIX = 'cvjse:cache:';

interface Entry {
  readonly savedAt: number;
  readonly body: unknown;
}

export function cachedClient(
  inner: HttpClient,
  store: KeyValueStore,
  ttlFor: (url: string) => number,
  now: () => number = Date.now,
): HttpClient {
  const memory = new Map<string, Entry>();
  return async (url) => {
    const key = PREFIX + url;
    const recent = memory.get(key);
    if (recent && now() - recent.savedAt < ttlFor(url)) return recent.body;
    const raw = store.getItem(key);
    if (raw) {
      try {
        const entry = JSON.parse(raw) as Entry;
        if (now() - entry.savedAt < ttlFor(url)) return entry.body;
      } catch {
        // Unreadable entry: fetch again and overwrite it.
      }
    }
    const body = await inner(url);
    const entry: Entry = { savedAt: now(), body };
    memory.set(key, entry);
    try {
      store.setItem(key, JSON.stringify(entry));
    } catch {
      clearCache(store); // Quota full: make room for next time, this search still gets its data.
    }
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
