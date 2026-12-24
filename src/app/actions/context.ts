/** What every group of actions works with. */
import type { DocumentStore } from '../documents';
import type { AppStorage, SlotName, SlotValue } from '../storage';
import type { AppState, Step, Store } from '../store';

export interface ActionContext {
  readonly store: Store;
  readonly storage: AppStorage;
  readonly documents: DocumentStore;
  readonly now: () => Date;
  busy(message: string): void;
  fail(message: string): void;
  /** A message that something is done. */
  say(message: string, undo?: () => void): void;
  goTo(step: Step): void;
}

/** Slots that the state holds under the same name. */
type SharedSlot = Extract<SlotName, keyof AppState>;

/** Changes a part of the state and stores it, in one step, so neither can be forgotten. */
export function keep<K extends SharedSlot>(context: ActionContext, slot: K, value: SlotValue<K>): void {
  context.storage.save(slot, value);
  context.store.update({ [slot]: value } as Partial<AppState>);
}

export const newId = (now: Date): string => `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
