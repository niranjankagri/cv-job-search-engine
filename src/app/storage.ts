/**
 * What the app keeps between visits, all in this browser's localStorage:
 * the profile (not the CV text itself), saved jobs and the chosen job boards. "Forget everything" removes it all,
 * including the response cache. Stored data is read defensively: an old or edited value falls back to defaults.
 */
import { clearCache, MemoryStore, type KeyValueStore } from '../jobs/cache';
import { SOURCE_IDS } from '../jobs/source-factory';
import type { Job, Profile, SourceId } from '../model/types';

const KEYS = {
  profile: 'cvjse:v1:profile',
  saved: 'cvjse:v1:saved',
  sources: 'cvjse:v1:sources',
} as const;

/** localStorage when the browser allows it, otherwise memory (private windows, blocked storage). */
export function browserStore(): KeyValueStore {
  try {
    const probe = 'cvjse:probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return new MemoryStore();
  }
}

function read<T>(store: KeyValueStore, key: string, valid: (value: unknown) => value is T): T | undefined {
  try {
    const raw = store.getItem(key);
    if (!raw) return undefined;
    const value: unknown = JSON.parse(raw);
    return valid(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function write(store: KeyValueStore, key: string, value: unknown): void {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the app keeps working, it just will not remember.
  }
}

const isProfile = (value: unknown): value is Profile =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray((value as Profile).titles) &&
  Array.isArray((value as Profile).skills) &&
  typeof (value as Profile).preference === 'object';

const isJobMap = (value: unknown): value is Record<string, Job> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isSourceList = (value: unknown): value is SourceId[] =>
  Array.isArray(value) && value.every((id) => SOURCE_IDS.includes(id as SourceId));

export class AppStorage {
  constructor(private readonly store: KeyValueStore) {}

  loadProfile(): Profile | undefined {
    return read(this.store, KEYS.profile, isProfile);
  }
  saveProfile(profile: Profile): void {
    write(this.store, KEYS.profile, profile);
  }

  loadSaved(): Record<string, Job> {
    return read(this.store, KEYS.saved, isJobMap) ?? {};
  }
  saveSaved(saved: Record<string, Job>): void {
    write(this.store, KEYS.saved, saved);
  }

  loadSources(): SourceId[] {
    return read(this.store, KEYS.sources, isSourceList) ?? [...SOURCE_IDS];
  }
  saveSources(sources: readonly SourceId[]): void {
    write(this.store, KEYS.sources, sources);
  }

  /** Removes everything this app stored. */
  forgetEverything(): void {
    for (const key of Object.values(KEYS)) this.store.removeItem(key);
    clearCache(this.store);
  }

  get keyValueStore(): KeyValueStore {
    return this.store;
  }
}
