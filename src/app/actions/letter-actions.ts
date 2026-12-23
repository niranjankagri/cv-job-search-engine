/** Cover letters and interview preparation: both start from a job and the CV. */
import {
  DEFAULT_LETTER_OPTIONS,
  LETTER_STYLES,
  writeLetter,
  type LetterOptions,
  type LetterStyle,
} from '../../letter/letter';
import type { Job } from '../../model/types';
import { guessTitle, type JobTarget } from '../../resume/requirement';
import type { LetterDocument } from '../documents';
import type { InterviewNotes } from '../storage';
import { newId, type ActionContext } from './context';
import { targetOf } from './resume-actions';

export class LetterActions {
  constructor(private readonly context: ActionContext) {}

  createForJob(job: Job): void {
    this.create(targetOf(job), job.location);
  }

  /** Writes the letter anew. One that the user edited is kept as a version first. */
  create(target: JobTarget, location?: string, change: Partial<LetterOptions> = {}): void {
    const { profile, cvText, letter } = this.context.store.get();
    if (!profile || !cvText) {
      this.context.goTo('letter');
      return;
    }
    const kept = letter?.edited ? this.saveVersion('before rewriting') : undefined;
    const job = target.title.trim() ? target : { ...target, title: guessTitle(target.text) ?? '' };
    const options = { ...(letter?.options ?? DEFAULT_LETTER_OPTIONS), ...change };
    const place = location ? { location } : {};
    const written = writeLetter({ cvText, profile, target: job, options, today: this.context.now(), ...place });
    this.context.store.update({
      letter: { target: job, options, ...written, ...place, edited: false, revision: (letter?.revision ?? 0) + 1 },
      step: 'letter',
      status: { kind: 'idle', message: kept ? `Your edits were kept as "${kept.name}".` : '' },
    });
  }

  edit(text: string): void {
    this.context.store.update((s) => (s.letter ? { letter: { ...s.letter, text, edited: true } } : {}));
  }

  saveVersion(note = ''): LetterDocument | undefined {
    const { letter } = this.context.store.get();
    if (!letter) return undefined;
    const now = this.context.now();
    const base = `Letter: ${[letter.target.title, letter.target.company].filter(Boolean).join(', ') || 'general'}`;
    const wanted = note ? `${base} (${note})` : base;
    const taken = new Set(this.context.documents.list().map((d) => d.name));
    let name = wanted;
    for (let n = 2; taken.has(name); n++) name = `${wanted} v${n}`;
    const document: LetterDocument = {
      kind: 'letter',
      id: `letter:${newId(now)}`,
      name,
      savedAt: now.toISOString(),
      target: letter.target,
      style: letter.options.style,
      text: letter.text,
    };
    this.context.documents.save(document);
    this.context.store.update({ documents: this.context.documents.list(), letter: { ...letter, edited: false } });
    return document;
  }

  openVersion(id: string): void {
    const document = this.context.documents.list().find((d) => d.id === id);
    if (document?.kind !== 'letter') return;
    if (this.context.store.get().letter?.edited) this.saveVersion('before opening another');
    const style = document.style in LETTER_STYLES ? (document.style as LetterStyle) : DEFAULT_LETTER_OPTIONS.style;
    this.context.store.update((s) => ({
      letter: {
        target: document.target,
        options: { ...(s.letter?.options ?? DEFAULT_LETTER_OPTIONS), style },
        text: document.text,
        hints: [],
        edited: false,
        revision: (s.letter?.revision ?? 0) + 1,
      },
      step: 'letter',
    }));
  }

  prepareInterview(target: JobTarget, key = 'general'): void {
    this.context.store.update({ interview: { target, key } });
    this.context.goTo('interview');
  }

  setInterviewNotes(key: string, change: Partial<InterviewNotes>): void {
    const { interviewNotes } = this.context.store.get();
    const notes = { ...interviewNotes, [key]: { notes: '', done: [], ...interviewNotes[key], ...change } };
    this.context.storage.save('interview', notes);
    this.context.store.update({ interviewNotes: notes });
  }
}
