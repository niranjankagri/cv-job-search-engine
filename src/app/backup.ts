/**
 * All of the user's data as one file, to keep or to move to another browser. Reading it back trusts nothing: the file
 * may be damaged, edited, or not ours, so every part goes through the same checks as stored data, and links that are
 * not web addresses are removed.
 */
import { safeUrl } from '../jobs/valid-job';
import type { Job } from '../model/types';
import type { Applications } from '../tracker/application';
import { isDocument, type StoredDocument } from './documents';
import { AppStorage, type SlotName, type SlotValue } from './storage';

const FORMAT = 'cv-job-search-backup';
const VERSION = 2;
const MAX_BYTES = 50_000_000;

/** What a backup carries. Not in it: which jobs were seen, and when the last search ran. */
export const BACKUP_SLOTS = [
  'profile',
  'profiles',
  'saved',
  'applications',
  'sources',
  'companies',
  'settings',
  'filters',
  'presets',
  'dismissed',
  'feedback',
  'mutedSignals',
  'interview',
] as const satisfies readonly SlotName[];
export type BackupSlot = (typeof BACKUP_SLOTS)[number];

export type BackupData = { readonly [K in BackupSlot]?: SlotValue<K> };

export interface Backup {
  readonly data: BackupData;
  readonly documents: readonly StoredDocument[];
}

export function writeBackup({ data, documents }: Backup, now: Date): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, createdAt: now.toISOString(), data, documents }, null, 1);
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

const withSafeLinks = (job: Job): Job => {
  const { logo, alternates, ...rest } = job;
  const links = alternates?.filter((link) => safeUrl(link.url));
  return {
    ...rest,
    url: safeUrl(job.url) ?? '',
    ...(safeUrl(logo) ? { logo } : {}),
    ...(links?.length ? { alternates: links } : {}),
  } as Job;
};

export function readBackup(text: string): Backup {
  if (text.length > MAX_BYTES) throw new BackupError('This file is too large for a backup of this app.');
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new BackupError('This file is not a backup of this app, or it is damaged.');
  }
  const { format, version, data, documents } = (typeof file === 'object' && file ? file : {}) as Record<
    string,
    unknown
  >;
  if (format !== FORMAT || typeof data !== 'object' || !data) {
    throw new BackupError('This file is not a backup of this app, or it is damaged.');
  }
  if (typeof version !== 'number' || version > VERSION) {
    throw new BackupError('This backup is from a newer version of the app. Reload the page and try again.');
  }
  const parts = Object.fromEntries(
    BACKUP_SLOTS.flatMap((slot) => {
      const value = AppStorage.check(slot, (data as Record<string, unknown>)[slot]);
      return value === undefined || !(slot in data) ? [] : [[slot, value]];
    }),
  ) as { -readonly [K in BackupSlot]?: SlotValue<K> };
  if (parts.saved) {
    parts.saved = Object.fromEntries(Object.entries(parts.saved).map(([id, job]) => [id, withSafeLinks(job)]));
  }
  if (parts.applications) {
    parts.applications = Object.fromEntries(
      Object.entries(parts.applications).map(([id, a]) => [id, { ...a, job: withSafeLinks(a.job) }]),
    ) as Applications;
  }
  return { data: parts, documents: Array.isArray(documents) ? documents.filter(isDocument) : [] };
}
