/** Writing, editing and keeping resumes. */
import type { Job, Profile } from '../../model/types';
import { guessTitle, readRequirement, type AskedSkill, type JobTarget } from '../../resume/requirement';
import { textToLines, type Resume, type ResumeSection } from '../../resume/resume';
import { originalResume, tailorResume } from '../../resume/tailor';
import { DEFAULT_TEMPLATE, inTemplateOrder, type TemplateId } from '../../resume/templates';
import type { ResumeDocument } from '../documents';
import type { ResumeDraft } from '../store';
import { newId, type ActionContext } from './context';

export const RESUME_DRAFT = 'resume:draft';
/** Typing in one box counts as one step until there is a pause this long. */
const PAUSE = 1500;
const MAX_STEPS = 100;

export const targetOf = (job: Job): JobTarget => ({
  title: job.title,
  company: job.company,
  text: [job.tags.join(', '), job.description].join('\n'),
});
const EMPTY: JobTarget = { title: '', company: '', text: '' };

export class ResumeActions {
  private past: Resume[] = [];
  private future: Resume[] = [];
  private lastEdit = { field: '', at: 0 };

  constructor(
    private readonly context: ActionContext,
    private readonly updateProfile: (profile: Profile) => void,
  ) {}

  /** The job for the next resume, typed before the CV is there. Kept in memory until the CV is read. */
  setPendingTarget(target: JobTarget | undefined): void {
    this.context.store.update({ pendingTarget: target });
  }

  /** Resume from a pasted description on the first page: at once when the CV is known, otherwise once it is read. */
  request(target: JobTarget): void {
    if (!target.text.trim()) {
      this.context.fail('Paste the job description first.');
      return;
    }
    if (this.context.store.get().cvText) {
      this.create(target);
      return;
    }
    this.context.store.update({
      pendingTarget: target,
      status: { kind: 'idle', message: 'Now choose your CV: the resume is written as soon as it is read.' },
    });
  }

  /** Resume for any job: the CV rebuilt around what `target` asks for. Edits of the current one are kept as a version. */
  create(target: JobTarget): void {
    const { profile, cvText } = this.context.store.get();
    if (!profile) return;
    if (!cvText) {
      // After a reload the profile is still here but the CV is not: the resume step asks for it, and the job is kept.
      this.setPendingTarget(target);
      this.context.goTo('resume');
      return;
    }
    if (!target.text.trim() && !target.title.trim()) {
      this.context.fail('Paste the job description first.');
      return;
    }
    const job = target.title.trim() ? target : { ...target, title: guessTitle(target.text) ?? '' };
    this.show(job, tailorResume(cvText, profile, job), originalResume(cvText, profile));
  }

  /** The master resume: the whole CV, for no job in particular. */
  createMaster(): void {
    const { profile, cvText } = this.context.store.get();
    if (!profile || !cvText) {
      this.context.goTo('resume');
      return;
    }
    const resume = originalResume(cvText, profile);
    this.show(EMPTY, { resume, changes: [], requirement: readRequirement(EMPTY, profile) }, resume);
  }

  private show(
    target: JobTarget,
    tailored: Pick<ResumeDraft, 'resume' | 'changes' | 'requirement'>,
    original: Resume,
    template: TemplateId = this.context.store.get().resume?.template ?? DEFAULT_TEMPLATE,
  ): void {
    const previous = this.context.store.get().resume;
    const kept = previous?.edited ? this.saveVersion('before rebuilding') : undefined;
    this.past = [];
    this.future = [];
    const resume = template === DEFAULT_TEMPLATE ? tailored.resume : inTemplateOrder(tailored.resume, template);
    this.context.store.update({
      pendingTarget: undefined,
      resume: {
        ...tailored,
        resume,
        target,
        original,
        template,
        edited: false,
        canUndo: false,
        canRedo: false,
        revision: (previous?.revision ?? 0) + 1,
      },
      step: 'resume',
      status: { kind: 'idle', message: kept ? `Your edits were kept as "${kept.name}".` : '' },
    });
    this.keepDraft();
  }

  edit(change: Partial<Omit<Resume, 'sections'>>): void {
    this.change(Object.keys(change).join(), (resume) => ({ ...resume, ...change }));
  }

  editSection(index: number, text: string): void {
    this.changeSection(index, `section-${index}`, (s) => ({ ...s, lines: textToLines(text, s.lines) }), false);
  }

  renameSection(index: number, heading: string): void {
    this.changeSection(index, `heading-${index}`, (s) => ({ ...s, heading }), false);
  }

  setSectionHidden(index: number, hidden: boolean): void {
    this.changeSection(index, '', ({ hidden: _old, ...s }) => (hidden ? { ...s, hidden } : s), true);
  }

  moveSection(index: number, by: -1 | 1): void {
    const to = index + by;
    this.change(
      '',
      (resume) => {
        const sections = [...resume.sections];
        const [moved] = sections.splice(index, 1);
        if (!moved || to < 0 || to > sections.length) return resume;
        sections.splice(to, 0, moved);
        return { ...resume, sections };
      },
      true,
    );
  }

  addSection(heading: string): void {
    if (!heading.trim()) return;
    const section: ResumeSection = { kind: 'other', heading: heading.trim(), lines: [] };
    this.change('', (resume) => ({ ...resume, sections: [...resume.sections, section] }), true);
  }

  setTemplate(template: TemplateId): void {
    const draft = this.context.store.get().resume;
    if (!draft || draft.template === template) return;
    this.change('', (resume) => inTemplateOrder(resume, template), true);
    this.context.store.update((s) => (s.resume ? { resume: { ...s.resume, template } } : {}));
    this.keepDraft();
  }

  private changeSection(
    index: number,
    field: string,
    change: (section: ResumeSection) => ResumeSection,
    rebuildEditor: boolean,
  ): void {
    this.change(
      field,
      (resume) => ({ ...resume, sections: resume.sections.map((s, i) => (i === index ? change(s) : s)) }),
      rebuildEditor,
    );
  }

  /** The user says they do have a skill the job asks for: it joins the profile and the resume's skills. */
  confirmSkill({ name, label }: AskedSkill): void {
    const { profile, resume } = this.context.store.get();
    if (!profile || !resume) return;
    if (!profile.skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      this.updateProfile({ ...profile, skills: [...profile.skills, { name, core: false, source: 'user' }] });
    }
    this.change(
      '',
      (current) => {
        const index = current.sections.findIndex((s) => s.kind === 'skills');
        const section: ResumeSection = current.sections[index] ?? { kind: 'skills', heading: 'Skills', lines: [] };
        const [first, ...rest] = section.lines;
        const text = first ? `${first.text}, ${label}` : label;
        const changed: ResumeSection = { ...section, lines: [{ kind: first?.kind ?? 'text', text }, ...rest] };
        if (index < 0) return { ...current, sections: [changed, ...current.sections] };
        return { ...current, sections: current.sections.map((s, i) => (i === index ? changed : s)) };
      },
      true,
    );
  }

  /** One change by the user. `field`: the box they type in, '' for a change that is a step of its own. */
  private change(field: string, change: (resume: Resume) => Resume, rebuildEditor = false): void {
    const draft = this.context.store.get().resume;
    if (!draft) return;
    const resume = change(draft.resume);
    if (resume === draft.resume) return;
    const at = this.context.now().getTime();
    const sameStep = field !== '' && field === this.lastEdit.field && at - this.lastEdit.at < PAUSE;
    if (!sameStep || this.past.length === 0) this.past = [...this.past, draft.resume].slice(-MAX_STEPS);
    this.future = [];
    this.lastEdit = { field, at };
    this.put(resume, draft.revision + (rebuildEditor ? 1 : 0));
  }

  private put(resume: Resume, revision: number): void {
    this.context.store.update((state) =>
      state.resume
        ? {
            resume: {
              ...state.resume,
              resume,
              revision,
              edited: true,
              canUndo: this.past.length > 0,
              canRedo: this.future.length > 0,
            },
          }
        : {},
    );
    this.keepDraft();
  }

  undo(): void {
    const draft = this.context.store.get().resume;
    const before = this.past.pop();
    if (!draft || !before) return;
    this.future.push(draft.resume);
    this.lastEdit = { field: '', at: 0 };
    this.put(before, draft.revision + 1);
  }

  redo(): void {
    const draft = this.context.store.get().resume;
    const next = this.future.pop();
    if (!draft || !next) return;
    this.past.push(draft.resume);
    this.lastEdit = { field: '', at: 0 };
    this.put(next, draft.revision + 1);
  }

  /** Keeps the current resume under a name, to come back to or to note in an application. */
  saveVersion(note = ''): ResumeDocument | undefined {
    const draft = this.context.store.get().resume;
    if (!draft) return undefined;
    const now = this.context.now();
    const base = [draft.target.title, draft.target.company].filter(Boolean).join(', ') || 'Master resume';
    const taken = new Set(this.context.documents.list().map((d) => d.name));
    const wanted = note ? `${base} (${note})` : base;
    let name = wanted;
    for (let n = 2; taken.has(name); n++) name = `${wanted} v${n}`;
    const document = { ...this.documentOf(draft), id: `resume:${newId(now)}`, name, savedAt: now.toISOString() };
    this.context.documents.save(document);
    this.context.store.update((s) => ({
      documents: this.context.documents.list(),
      ...(s.resume ? { resume: { ...s.resume, edited: false } } : {}),
    }));
    return document;
  }

  private documentOf(draft: ResumeDraft): Omit<ResumeDocument, 'id' | 'name' | 'savedAt'> {
    const { target, resume, original, template } = draft;
    return { kind: 'resume', target, resume, original, template };
  }

  /** The working copy, offered again after a reload when the user keeps documents. */
  private keepDraft(): void {
    const { resume } = this.context.store.get();
    if (!resume) return;
    this.context.documents.save({
      ...this.documentOf(resume),
      id: RESUME_DRAFT,
      name: 'Draft',
      savedAt: this.context.now().toISOString(),
      draft: true,
    });
  }

  openVersion(id: string, stay = false): void {
    const { profile, step } = this.context.store.get();
    const document = this.context.documents.list().find((d) => d.id === id);
    if (!profile || document?.kind !== 'resume') return;
    const { target, resume, original = resume, template } = document;
    this.show(
      target,
      { resume, changes: [], requirement: readRequirement(target, profile) },
      original,
      DEFAULT_TEMPLATE,
    );
    // The version keeps the order of sections it was saved with.
    this.context.store.update((s) =>
      s.resume ? { resume: { ...s.resume, template: template ?? DEFAULT_TEMPLATE }, ...(stay ? { step } : {}) } : {},
    );
  }

  reset(): void {
    this.past = [];
    this.future = [];
  }
}
