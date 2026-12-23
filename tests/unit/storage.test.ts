import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { readBackup, writeBackup } from '../../src/app/backup';
import { DocumentStore, isDocument, type StoredDocument } from '../../src/app/documents';
import { DEFAULT_FILTERS, readFilters } from '../../src/app/filters';
import { DEFAULT_SETTINGS, readSettings } from '../../src/app/settings';
import { AppStorage } from '../../src/app/storage';
import { MemoryStore, tableCache, type CacheEntry } from '../../src/jobs/cache';
import { DatabaseTable, MemoryTable, openDatabase } from '../../src/storage/indexed-db';
import { anApplication, applicationsOf } from '../builders/application-builder';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

const cv: StoredDocument = {
  kind: 'cv',
  id: 'cv:current',
  name: 'CV',
  text: 'Jo Roe',
  savedAt: '2026-12-22T00:00:00Z',
};

describe('upgrade from version 1', () => {
  const old = () => {
    const store = new MemoryStore();
    const job = aJob().build();
    store.setItem('cvjse:v1:profile', JSON.stringify(aProfile().withSkills('Java').build()));
    store.setItem('cvjse:v1:saved', JSON.stringify({ [job.id]: job }));
    store.setItem('cvjse:v1:sources', '["remotive"]');
    return { store, job };
  };

  it('keeps profile, saved jobs and boards, and removes the old keys', () => {
    const { store, job } = old();
    const storage = new AppStorage(store);
    expect(storage.loadProfile()?.skills[0]?.name).toBe('Java');
    expect(storage.loadSaved()).toEqual({ [job.id]: job });
    expect(storage.loadSources()).toEqual(['remotive']);
    expect(store.getItem('cvjse:v1:profile')).toBeNull();
  });

  it('newer data wins, and a full storage loses nothing', () => {
    const { store } = old();
    store.setItem('cvjse:v2:sources', '["jobicy"]');
    expect(new AppStorage(store).loadSources()).toEqual(['jobicy']);
    const full = old().store;
    full.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    new AppStorage(full);
    expect(full.getItem('cvjse:v1:saved')).not.toBeNull();
  });
});

describe('stored data', () => {
  it('one damaged entry does not cost the others', () => {
    const store = new MemoryStore();
    const good = anApplication().build();
    store.setItem('cvjse:v2:applications', JSON.stringify({ [good.id]: good, bad: { id: 'bad' }, worse: null }));
    store.setItem('cvjse:v2:companies', '[{"platform":"ashby","company":"x"},{"platform":"ashby","company":"../x"},3]');
    store.setItem('cvjse:v2:presets', '[{"id":"1","name":"A","filters":{"minScore":70}},{"id":2}]');
    const storage = new AppStorage(store);
    expect(storage.load('applications')).toEqual({ [good.id]: good });
    expect(storage.load('companies')).toEqual([{ platform: 'ashby', company: 'x' }]);
    expect(storage.load('presets')).toEqual([{ id: '1', name: 'A', filters: { ...DEFAULT_FILTERS, minScore: 70 } }]);
  });

  it('a full storage is reported, and the app goes on', () => {
    const store = new MemoryStore();
    const onError = vi.fn();
    const storage = new AppStorage(store, onError);
    store.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(storage.save('dismissed', ['a'])).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('the choice "do not remember me" removes everything but the settings, and stores nothing new', () => {
    const store = new MemoryStore();
    const storage = new AppStorage(store);
    storage.save('profile', aProfile().build());
    storage.save('settings', { ...DEFAULT_SETTINGS, remember: false });
    storage.setRemember(false);
    storage.save('profile', aProfile().build());
    expect(store.length).toBe(1);
    expect(new AppStorage(store).load('settings').remember).toBe(false);
  });

  it('settings and filters: known values of the right type, the rest are defaults', () => {
    expect(
      readSettings({ theme: 'pink', keepDocuments: 'yes', compactCards: true, weights: { skills: 80, title: -1 } }),
    ).toEqual({
      ...DEFAULT_SETTINGS,
      compactCards: true,
      weights: { ...DEFAULT_SETTINGS.weights, skills: 80 },
    });
    expect(readSettings(null)).toBe(DEFAULT_SETTINGS);
    expect(
      readFilters({ minScore: '5', skills: ['Java'], levels: [1], sort: 'random', posted: '99', extra: 1 }),
    ).toEqual({
      ...DEFAULT_FILTERS,
      skills: ['Java'],
    });
    expect(readFilters('x')).toBe(DEFAULT_FILTERS);
  });
});

describe('browser database', () => {
  it('keeps, lists, removes and clears values', async () => {
    const database = await openDatabase();
    if (!database) throw new Error('no database');
    for (const table of [new DatabaseTable<string>(database, 'documents'), new MemoryTable<string>()]) {
      await table.set('a', '1');
      await table.set('b', '2');
      expect(await table.get('a')).toBe('1');
      expect(await table.get('x')).toBeUndefined();
      await table.remove('a');
      expect(await table.all()).toEqual(['2']);
      await table.clear();
      expect(await table.all()).toEqual([]);
    }
  });

  it('without a database the app falls back instead of failing', async () => {
    const broken = {
      open: () => {
        throw new Error('blocked');
      },
    } as unknown as IDBFactory;
    expect(await openDatabase(broken)).toBeUndefined();
  });
});

describe('cached board answers', () => {
  it('are kept in the database; those of last week are swept out', async () => {
    const now = TODAY.getTime();
    for (const table of [
      new MemoryTable<CacheEntry>(),
      new DatabaseTable<CacheEntry>((await openDatabase()) as IDBDatabase, 'responses'),
    ]) {
      await table.set('old', { savedAt: now - 8 * 86_400_000, body: 1 });
      await table.set('new', { savedAt: now - 1000, body: 2 });
      const cache = tableCache(table, () => now);
      await vi.waitFor(async () => expect(await cache.get('old')).toBeUndefined());
      expect(await cache.get('new')).toEqual({ savedAt: now - 1000, body: 2 });
      await cache.clear();
      expect(await table.all()).toEqual([]);
    }
  });

  it('a full disk costs a cached answer, not the search', async () => {
    const table = new MemoryTable<CacheEntry>();
    table.set = () => Promise.reject(new Error('QuotaExceededError'));
    await expect(tableCache(table).set('x', { savedAt: 1, body: 1 })).resolves.toBeUndefined();
  });
});

describe('documents', () => {
  it('stay in memory until the user allows keeping them', async () => {
    let keep = false;
    const table = new MemoryTable<StoredDocument>();
    const store = new DocumentStore(table, () => keep);
    store.save(cv);
    expect(store.list()).toEqual([cv]);
    expect(await table.all()).toEqual([]);
    keep = true;
    await store.setKeeping(true);
    expect(await table.all()).toEqual([cv]);

    const next = new DocumentStore(table, () => true);
    await next.load();
    expect(next.list()).toEqual([cv]);
    await next.setKeeping(false);
    expect(await table.all()).toEqual([]);
  });

  it('a refused write is reported; damaged documents are not loaded', async () => {
    const table = new MemoryTable<StoredDocument>();
    table.set = async () => {
      throw new Error('QuotaExceededError');
    };
    const onError = vi.fn();
    new DocumentStore(table, () => true, onError).save(cv);
    await Promise.resolve();
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    for (const bad of [null, {}, { ...cv, text: 1 }, { ...cv, kind: 'resume' }, { ...cv, kind: 'letter', target: {} }])
      expect(isDocument(bad)).toBe(false);
  });
});

describe('backup', () => {
  const application = anApplication().movedTo('applied', '2026-12-01').build();
  const data = {
    profile: aProfile().withSkills('Java').build(),
    saved: { [application.id]: application.job },
    applications: applicationsOf(application),
    settings: { ...DEFAULT_SETTINGS, theme: 'dark' as const },
  };

  it('comes back as it was', () => {
    expect(readBackup(writeBackup({ data, documents: [cv] }, TODAY))).toEqual({ data, documents: [cv] });
  });

  it('refuses other files, damaged ones and newer versions with a clear message', () => {
    for (const text of ['x', '[]', '{"a":1}', 'null'])
      expect(() => readBackup(text)).toThrow('not a backup of this app');
    const newer = JSON.stringify({ format: 'cv-job-search-backup', version: 99, data: {} });
    expect(() => readBackup(newer)).toThrow('newer version');
  });

  it('takes nothing dangerous from an edited file', () => {
    const job = { ...aJob().build(), url: 'javascript:alert(1)', logo: 'javascript:x' };
    const text = writeBackup({ data: { saved: { [job.id]: job } }, documents: [] }, TODAY).replace(
      '"data": {',
      '"data": {"unknown": 1, "profile": {"titles": 3},',
    );
    const { data: read } = readBackup(text);
    expect(Object.keys(read)).toEqual(['saved']);
    expect(read.saved?.[job.id]).toMatchObject({ url: '' });
    expect(read.saved?.[job.id]).not.toHaveProperty('logo');
  });
});
