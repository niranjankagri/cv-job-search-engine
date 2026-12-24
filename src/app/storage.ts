/**
 * What the app keeps between visits in this browser's localStorage: the profile (not the CV text itself), saved jobs,
 * applications, filters and settings. Larger and more personal texts are in app/documents.ts.
 *
 * Stored data is read defensively: an old, edited or damaged value falls back to its default, and never stops the
 * page. Layouts of earlier versions are brought up to date first (storage/migrations.ts).
 */
import { clearCache, MemoryStore, type KeyValueStore } from '../jobs/cache';
import { isHealth, type HealthByName } from '../jobs/source-health';
import { SOURCE_IDS } from '../jobs/source-factory';
import { COMPANY_PLATFORMS } from '../jobs/sources/company-boards';
import type { BoardId, CompanyBoard, Job, Profile } from '../model/types';
import { isFeedback, type Feedback } from '../recommend/feedback';
import { keyOf, migrate } from '../storage/migrations';
import { APPLICATION_STATUSES, type Application, type Applications } from '../tracker/application';
import { DEFAULT_FILTERS, readFilters, type Filters } from './filters';
import { DEFAULT_SETTINGS, readSettings, type Settings } from './settings';

/** A profile the user saved under a name. */
export interface NamedProfile {
  readonly id: string;
  readonly name: string;
  readonly profile: Profile;
  readonly savedAt: string;
}

/** A search the user saved: profile and filters are applied together. */
export interface SearchPreset {
  readonly id: string;
  readonly name: string;
  readonly filters: Filters;
}

export interface InterviewNotes {
  readonly notes: string;
  /** Ids of the checklist items that are done. */
  readonly done: readonly string[];
}

/** When each job was first seen, for "new since the last search" and the trend. */
export type SeenJobs = Readonly<Record<string, string>>;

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

type Reader<T> = (value: unknown) => T | undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

export const isProfile = (value: unknown): value is Profile =>
  isObject(value) &&
  isStringList(value.titles) &&
  Array.isArray(value.skills) &&
  value.skills.every((skill) => isObject(skill) && typeof skill.name === 'string') &&
  Array.isArray(value.languages) &&
  value.languages.every((language) => isObject(language) && typeof language.name === 'string') &&
  typeof value.yearsOfExperience === 'number' &&
  isStringList(value.excludeWords) &&
  isObject(value.preference);

export const isJob = (value: unknown): value is Job =>
  isObject(value) &&
  ['id', 'source', 'title', 'company', 'url', 'location', 'description'].every(
    (key) => typeof value[key] === 'string',
  ) &&
  isStringList(value.tags);

export const isApplication = (value: unknown): value is Application =>
  isObject(value) &&
  isJob(value.job) &&
  value.id === value.job.id &&
  APPLICATION_STATUSES.includes(value.status as Application['status']) &&
  Array.isArray(value.history) &&
  value.history.every(
    (change) => isObject(change) && typeof change.at === 'string' && typeof change.status === 'string',
  );

/** Keeps the entries of a record that pass the check: one damaged job must not cost the others. */
const recordOf =
  <T>(valid: (value: unknown) => value is T): Reader<Record<string, T>> =>
  (value) =>
    isObject(value)
      ? (Object.fromEntries(Object.entries(value).filter(([, item]) => valid(item))) as Record<string, T>)
      : undefined;

const listOf =
  <T>(valid: (value: unknown) => value is T): Reader<T[]> =>
  (value) =>
    Array.isArray(value) ? value.filter(valid) : undefined;

const isNamedProfile = (value: unknown): value is NamedProfile =>
  isObject(value) && typeof value.id === 'string' && typeof value.name === 'string' && isProfile(value.profile);
const isCompany = (value: unknown): value is CompanyBoard =>
  isObject(value) &&
  typeof value.company === 'string' &&
  /^[\w.%-]+$/.test(value.company) &&
  String(value.platform) in COMPANY_PLATFORMS;
const isNotes = (value: unknown): value is InterviewNotes =>
  isObject(value) && typeof value.notes === 'string' && isStringList(value.done);

/** Every slot: how its content is checked, and what it is when nothing (valid) is stored. */
const SLOTS = {
  profile: {
    read: ((v) => (isProfile(v) ? v : undefined)) as Reader<Profile>,
    empty: undefined as Profile | undefined,
  },
  profiles: { read: listOf(isNamedProfile), empty: [] as NamedProfile[] },
  saved: { read: recordOf(isJob), empty: {} as Record<string, Job> },
  applications: { read: recordOf(isApplication), empty: {} as Applications },
  sources: {
    read: ((v) => (isStringList(v) && v.every((id) => SOURCE_IDS.includes(id as BoardId)) ? v : undefined)) as Reader<
      BoardId[]
    >,
    empty: SOURCE_IDS as BoardId[],
  },
  companies: { read: listOf(isCompany), empty: [] as CompanyBoard[] },
  settings: { read: readSettings as Reader<Settings>, empty: DEFAULT_SETTINGS },
  filters: { read: readFilters as Reader<Filters>, empty: DEFAULT_FILTERS },
  previousFilters: {
    read: ((v) => (isObject(v) ? readFilters(v) : undefined)) as Reader<Filters>,
    empty: undefined as Filters | undefined,
  },
  presets: {
    read: ((v) =>
      Array.isArray(v)
        ? v.flatMap((p) =>
            isObject(p) && typeof p.id === 'string' && typeof p.name === 'string'
              ? [{ id: p.id, name: p.name, filters: readFilters(p.filters) }]
              : [],
          )
        : undefined) as Reader<SearchPreset[]>,
    empty: [] as SearchPreset[],
  },
  dismissed: { read: listOf((v): v is string => typeof v === 'string'), empty: [] as string[] },
  feedback: { read: recordOf(isFeedback), empty: {} as Readonly<Record<string, Feedback>> },
  /** Learned preferences that the user switched off. */
  mutedSignals: { read: listOf((v): v is string => typeof v === 'string'), empty: [] as string[] },
  seen: { read: recordOf((v): v is string => typeof v === 'string'), empty: {} as SeenJobs },
  /** For the server's language model. Never part of a backup. */
  accessCode: {
    read: ((v) => (typeof v === 'string' ? v.slice(0, 200) : undefined)) as Reader<string>,
    empty: '' as string,
  },
  interview: { read: recordOf(isNotes), empty: {} as Readonly<Record<string, InterviewNotes>> },
  /** How each board answered lately. */
  health: { read: recordOf(isHealth), empty: {} as HealthByName },
  /** When each kind of report was last opened, to say when a new one is due. */
  reports: { read: recordOf((v): v is string => typeof v === 'string'), empty: {} as Readonly<Record<string, string>> },
  /** When the last search ran; undefined before the first one. */
  searchedAt: {
    read: ((v) => (typeof v === 'string' ? v : undefined)) as Reader<string>,
    empty: undefined as string | undefined,
  },
} as const;

export type SlotName = keyof typeof SLOTS;
export type SlotValue<K extends SlotName> = (typeof SLOTS)[K]['empty'];

/** Kept even when the user does not want to be remembered: the wish itself, and what says nothing about them. */
const ALWAYS: readonly SlotName[] = ['settings'];

export class AppStorage {
  private remember: boolean;

  constructor(
    private readonly store: KeyValueStore,
    /** Told when the browser refuses to store something. */
    public onError: (error: unknown) => void = () => undefined,
  ) {
    migrate(store);
    this.remember = this.load('settings').remember;
  }

  /** The stored value of a slot, checked, or its default. */
  load<K extends SlotName>(slot: K): SlotValue<K> {
    const { read, empty } = SLOTS[slot];
    try {
      const raw = this.store.getItem(keyOf(slot));
      return ((raw ? read(JSON.parse(raw)) : undefined) ?? empty) as SlotValue<K>;
    } catch {
      return empty as SlotValue<K>;
    }
  }

  /** Stores a slot. False when the browser refused: the app keeps working, it just will not remember. */
  save<K extends SlotName>(slot: K, value: SlotValue<K>): boolean {
    if (!this.remember && !ALWAYS.includes(slot)) return true;
    try {
      if (value === undefined) this.store.removeItem(keyOf(slot));
      else this.store.setItem(keyOf(slot), JSON.stringify(value));
      return true;
    } catch (error) {
      this.onError(error);
      return false;
    }
  }

  /** The same check for data from a backup file: undefined when nothing in it can be used. */
  static check<K extends SlotName>(slot: K, value: unknown): SlotValue<K> | undefined {
    return SLOTS[slot].read(value) as SlotValue<K> | undefined;
  }

  /** Switching off removes what is stored, except the settings themselves. */
  setRemember(on: boolean): void {
    this.remember = on;
    if (on) return;
    for (const slot of Object.keys(SLOTS) as SlotName[]) if (!ALWAYS.includes(slot)) this.store.removeItem(keyOf(slot));
  }

  loadProfile(): Profile | undefined {
    return this.load('profile');
  }
  loadSaved(): Record<string, Job> {
    return this.load('saved');
  }
  loadSources(): BoardId[] {
    return [...this.load('sources')];
  }

  /** Removes everything this app stored. */
  forgetEverything(): void {
    for (const slot of Object.keys(SLOTS)) this.store.removeItem(keyOf(slot));
    clearCache(this.store);
    this.remember = DEFAULT_SETTINGS.remember;
  }

  get keyValueStore(): KeyValueStore {
    return this.store;
  }
}
