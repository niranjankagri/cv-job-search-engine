/**
 * Texts the user worked on: the CV, resumes and cover letters. They are the most personal data in the app, so they
 * stay in memory unless the user switches "Keep my documents" on; then they go into the browser's database.
 */
import type { JobTarget } from '../resume/requirement';
import type { Resume } from '../resume/resume';
import type { TemplateId } from '../resume/templates';
import type { Table } from '../storage/indexed-db';

interface DocumentBase {
  readonly id: string;
  readonly name: string;
  /** ISO date-time. */
  readonly savedAt: string;
}

export interface CvDocument extends DocumentBase {
  readonly kind: 'cv';
  readonly text: string;
}
export interface ResumeDocument extends DocumentBase {
  readonly kind: 'resume';
  readonly target: JobTarget;
  readonly resume: Resume;
  /** The CV before tailoring, to compare with. */
  readonly original?: Resume;
  readonly template?: TemplateId;
  /** The working copy that is offered again after a reload; not a version the user saved. */
  readonly draft?: boolean;
}
export interface LetterDocument extends DocumentBase {
  readonly kind: 'letter';
  readonly target: JobTarget;
  readonly style: string;
  readonly text: string;
  readonly draft?: boolean;
}
export type StoredDocument = CvDocument | ResumeDocument | LetterDocument;

export const CURRENT_CV = 'cv:current';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Checks a document from a backup file or an older version before anything uses it. */
export function isDocument(value: unknown): value is StoredDocument {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.savedAt !== 'string'
  ) {
    return false;
  }
  if (value.kind === 'cv') return typeof value.text === 'string';
  if (!isObject(value.target) || typeof value.target.text !== 'string' || typeof value.target.title !== 'string')
    return false;
  if (value.kind === 'letter') return typeof value.text === 'string' && typeof value.style === 'string';
  if (value.kind !== 'resume' || !isObject(value.resume)) return false;
  const { name, headline, contact, sections } = value.resume;
  return (
    typeof name === 'string' &&
    typeof headline === 'string' &&
    Array.isArray(contact) &&
    Array.isArray(sections) &&
    sections.every(
      (s: unknown) =>
        isObject(s) &&
        typeof s.heading === 'string' &&
        Array.isArray(s.lines) &&
        s.lines.every((l: unknown) => isObject(l) && typeof l.text === 'string' && typeof l.kind === 'string'),
    )
  );
}

/** Keeps documents in memory, and in the browser's database while that is allowed. */
export class DocumentStore {
  private documents = new Map<string, StoredDocument>();

  constructor(
    private readonly table: Table<StoredDocument>,
    private keep: () => boolean,
    /** Told when the browser refuses to store a document. */
    private readonly onError: (error: unknown) => void = () => undefined,
  ) {}

  /** Reads what an earlier visit kept. */
  async load(): Promise<void> {
    if (!this.keep()) return;
    try {
      for (const document of await this.table.all()) {
        if (isDocument(document) && !this.documents.has(document.id)) this.documents.set(document.id, document);
      }
    } catch (error) {
      this.onError(error);
    }
  }

  list(): StoredDocument[] {
    return [...this.documents.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  save(document: StoredDocument): void {
    this.documents.set(document.id, document);
    if (this.keep()) void this.table.set(document.id, document).catch(this.onError);
  }

  remove(id: string): void {
    this.documents.delete(id);
    void this.table.remove(id).catch(this.onError);
  }

  /** The user switched keeping on or off: write everything down, or remove it from the browser. */
  async setKeeping(on: boolean): Promise<void> {
    try {
      if (!on) await this.table.clear();
      else await Promise.all([...this.documents.values()].map((document) => this.table.set(document.id, document)));
    } catch (error) {
      this.onError(error);
    }
  }

  async clear(): Promise<void> {
    this.documents.clear();
    await this.table.clear().catch(this.onError);
  }
}
