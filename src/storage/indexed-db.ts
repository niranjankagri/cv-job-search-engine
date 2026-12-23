/**
 * The browser's database, for what is too large for localStorage: the boards' answers and, when the user allows it,
 * CV texts and written documents. A thin promise layer; each table keeps values under a string key.
 *
 * Opening can fail (private windows, blocked storage). `openDatabase` then returns undefined and the app falls back to
 * memory, so everything works but nothing is remembered.
 */
const NAME = 'cvjse';
/** Raise this and add a step below when a table is added or changes shape. */
const VERSION = 1;
export const TABLES = ['responses', 'documents'] as const;
export type TableName = (typeof TABLES)[number];

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The browser database failed'));
  });

export async function openDatabase(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<IDBDatabase | undefined> {
  if (!factory) return undefined;
  try {
    const request = factory.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const table of TABLES) {
        if (!request.result.objectStoreNames.contains(table)) request.result.createObjectStore(table);
      }
    };
    const database = await done(request);
    // Another tab with a newer version of the app must be able to upgrade.
    database.onversionchange = () => database.close();
    return database;
  } catch {
    return undefined;
  }
}

/** One table of keyed values. */
export interface Table<T> {
  get(key: string): Promise<T | undefined>;
  all(): Promise<T[]>;
  set(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  /** Removes the values that `test` picks. */
  removeWhere(test: (value: T) => boolean): Promise<void>;
  clear(): Promise<void>;
}

export class DatabaseTable<T> implements Table<T> {
  constructor(
    private readonly database: IDBDatabase,
    private readonly name: TableName,
  ) {}

  private store(mode: IDBTransactionMode): IDBObjectStore {
    return this.database.transaction(this.name, mode).objectStore(this.name);
  }

  get(key: string): Promise<T | undefined> {
    return done(this.store('readonly').get(key) as IDBRequest<T | undefined>);
  }
  all(): Promise<T[]> {
    return done(this.store('readonly').getAll() as IDBRequest<T[]>);
  }
  async set(key: string, value: T): Promise<void> {
    await done(this.store('readwrite').put(value, key));
  }
  async remove(key: string): Promise<void> {
    await done(this.store('readwrite').delete(key));
  }
  async removeWhere(test: (value: T) => boolean): Promise<void> {
    const request = this.store('readwrite').openCursor();
    await new Promise<void>((resolve, reject) => {
      request.onerror = () => reject(request.error ?? new Error('The browser database failed'));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve();
        if (test(cursor.value as T)) cursor.delete();
        cursor.continue();
      };
    });
  }
  async clear(): Promise<void> {
    await done(this.store('readwrite').clear());
  }
}

/** The same in memory: for tests, and when the browser refuses its database. */
export class MemoryTable<T> implements Table<T> {
  private readonly map = new Map<string, T>();
  async get(key: string): Promise<T | undefined> {
    return this.map.get(key);
  }
  async all(): Promise<T[]> {
    return [...this.map.values()];
  }
  async set(key: string, value: T): Promise<void> {
    this.map.set(key, value);
  }
  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
  async removeWhere(test: (value: T) => boolean): Promise<void> {
    for (const [key, value] of this.map) if (test(value)) this.map.delete(key);
  }
  async clear(): Promise<void> {
    this.map.clear();
  }
}
