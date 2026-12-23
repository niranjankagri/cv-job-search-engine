/**
 * Brings what an earlier version of the app stored to the current layout, so an update never costs anyone their
 * profile or saved jobs. The old keys are removed only after the new ones are written.
 */
import type { KeyValueStore } from '../jobs/cache';

export const STORAGE_VERSION = 2;
export const keyOf = (slot: string): string => `cvjse:v${STORAGE_VERSION}:${slot}`;

/** Slots that version 1 had; their content is still valid, because version 2 only added optional fields. */
const FROM_V1 = ['profile', 'saved', 'sources'] as const;

export function migrate(store: KeyValueStore): void {
  for (const slot of FROM_V1) {
    const oldKey = `cvjse:v1:${slot}`;
    try {
      const value = store.getItem(oldKey);
      if (value === null) continue;
      if (store.getItem(keyOf(slot)) === null) store.setItem(keyOf(slot), value);
      store.removeItem(oldKey);
    } catch {
      // Storage full or blocked: the old key stays, and the next visit tries again.
    }
  }
}
