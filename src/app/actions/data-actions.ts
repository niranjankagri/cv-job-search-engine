/** Settings, named profiles, and the user's control over their own data. */
import type { Profile } from '../../model/types';
import { BACKUP_SLOTS, readBackup, writeBackup, type BackupData } from '../backup';
import { CURRENT_CV } from '../documents';
import type { Settings } from '../settings';
import type { SlotName, SlotValue } from '../storage';
import { keep, newId, type ActionContext } from './context';

export class DataActions {
  constructor(
    private readonly context: ActionContext,
    private readonly rescore: () => void,
  ) {}

  setSettings(change: Partial<Settings>): void {
    const { store, storage, documents } = this.context;
    const before = store.get().settings;
    const settings = { ...before, ...change };
    keep(this.context, 'settings', settings);
    if (settings.remember !== before.remember) {
      storage.setRemember(settings.remember);
      if (settings.remember) this.storeAll();
    }
    if (settings.keepDocuments !== before.keepDocuments) void documents.setKeeping(settings.keepDocuments);
    const scoring = (['weights', 'limits', 'learnPreferences', 'preferenceStrength'] as const).some(
      (name) => settings[name] !== before[name],
    );
    if (scoring && store.get().results.length > 0) this.rescore();
  }

  /** Everything a backup carries, as it is on the page now. */
  private current(): BackupData {
    const { interviewNotes, ...state } = this.context.store.get();
    const values: Partial<Record<SlotName, unknown>> = { ...state, interview: interviewNotes };
    return Object.fromEntries(BACKUP_SLOTS.map((slot) => [slot, values[slot]]).filter(([, v]) => v !== undefined));
  }

  private storeAll(): void {
    for (const [slot, value] of Object.entries(this.current())) {
      this.context.storage.save(slot as SlotName, value as SlotValue<SlotName>);
    }
  }

  saveProfileAs(name: string): void {
    const { profile, profiles, cvText } = this.context.store.get();
    if (!profile || !name.trim()) return;
    const existing = profiles.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
    const id = existing?.id ?? newId(this.context.now());
    const savedAt = this.context.now().toISOString();
    const entry = { id, name: name.trim(), profile, savedAt };
    keep(this.context, 'profiles', [...profiles.filter((p) => p.id !== id), entry]);
    if (cvText) this.keepCv(`cv:${id}`, name.trim(), cvText);
    this.context.say(`Profile "${name.trim()}" saved.`);
  }

  /** Switches to a saved profile, with the CV it was made from when that is still known. */
  useProfile(id: string): void {
    const { store, storage, documents } = this.context;
    const entry = store.get().profiles.find((p) => p.id === id);
    if (!entry) return;
    const cv = documents.list().find((d) => d.id === `cv:${id}`);
    storage.save('profile', entry.profile);
    store.update({ profile: entry.profile, cvText: cv?.kind === 'cv' ? cv.text : undefined });
    this.rescore();
    this.context.say(`Using profile "${entry.name}".`);
  }

  removeProfile(id: string): void {
    keep(
      this.context,
      'profiles',
      this.context.store.get().profiles.filter((p) => p.id !== id),
    );
    this.removeDocument(`cv:${id}`);
  }

  keepCv(id: string, name: string, text: string): void {
    this.context.documents.save({ kind: 'cv', id, name, text, savedAt: this.context.now().toISOString() });
    this.context.store.update({ documents: this.context.documents.list() });
  }

  removeDocument(id: string): void {
    this.context.documents.remove(id);
    this.context.store.update({ documents: this.context.documents.list() });
  }

  exportBackup(): string {
    return writeBackup({ data: this.current(), documents: this.context.documents.list() }, this.context.now());
  }

  /** Replaces the user's data with that of a backup. Nothing is changed when the file cannot be used. */
  importBackup(text: string): boolean {
    const { store, storage, documents } = this.context;
    let backup;
    try {
      backup = readBackup(text);
    } catch (error) {
      this.context.fail(error instanceof Error ? error.message : String(error));
      return false;
    }
    const { interview, settings, ...rest } = backup.data;
    // First the settings: they decide whether the rest may be stored.
    if (settings) this.setSettings(settings);
    for (const [slot, value] of Object.entries({ ...rest, ...(interview ? { interview } : {}) })) {
      storage.save(slot as SlotName, value as SlotValue<SlotName>);
    }
    for (const document of backup.documents) documents.save(document);
    const cv = backup.documents.find((d) => d.id === CURRENT_CV);
    store.update({
      ...rest,
      ...(interview ? { interviewNotes: interview } : {}),
      ...(cv?.kind === 'cv' ? { cvText: cv.text } : {}),
      documents: documents.list(),
    });
    this.rescore();
    this.context.say('Backup restored.');
    return true;
  }

  /** A part that the user changed is no longer a guess of the reader. */
  static withoutConfidence(before: Profile | undefined, after: Profile): Profile {
    if (!after.confidence || !before) return after;
    const changed = {
      name: before.name !== after.name,
      titles: before.titles !== after.titles,
      skills: before.skills !== after.skills,
      years: before.yearsOfExperience !== after.yearsOfExperience,
      languages: before.languages !== after.languages,
      location: before.city !== after.city || before.countryCode !== after.countryCode,
    };
    const confidence = Object.fromEntries(
      Object.entries(after.confidence).filter(([field]) => !changed[field as keyof typeof changed]),
    );
    return { ...after, confidence };
  }
}
