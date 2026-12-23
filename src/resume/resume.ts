/**
 * The resume as data: a header and sections made of typed lines. The tailoring rules write it, the editor changes
 * it, and the exporters (preview, text, Word) read it, so all three always show the same document.
 */
import type { SectionKind } from '../cv/sections';

/**
 * entry: a job or project title. detail: its dates. bullet: a list item. text: anything else.
 */
export type LineKind = 'entry' | 'detail' | 'bullet' | 'text';

export interface ResumeLine {
  readonly kind: LineKind;
  readonly text: string;
}

export interface ResumeSection {
  readonly kind: SectionKind;
  readonly heading: string;
  readonly lines: readonly ResumeLine[];
  /** Kept in the editor, left out of the document. */
  readonly hidden?: boolean;
}

export interface Resume {
  readonly name: string;
  readonly headline: string;
  /** Contact lines as the CV has them. */
  readonly contact: readonly string[];
  readonly sections: readonly ResumeSection[];
}

/** Sections that are shown and have something in them: an emptied section disappears from the document, heading included. */
export const filledSections = (resume: Resume): readonly ResumeSection[] =>
  resume.sections.filter((section) => !section.hidden && section.lines.some((line) => line.text.trim()));

/** The lines of a section the way the editor and the .txt export show them: bullets start with "- ". */
export const linesToText = (lines: readonly ResumeLine[]): string =>
  lines.map((line) => (line.kind === 'bullet' ? `- ${line.text}` : line.text)).join('\n');

/**
 * Edited text back to typed lines. A line keeps the kind it had before when its text is unchanged; a new line is a
 * bullet when it starts with a bullet sign, otherwise plain text.
 */
export function textToLines(text: string, before: readonly ResumeLine[]): ResumeLine[] {
  const kinds = new Map(before.filter((l) => l.kind !== 'bullet').map((l) => [l.text, l.kind]));
  return text
    .split(/\r?\n/)
    .map((raw, i): ResumeLine => {
      const bullet = /^\s*[-•*]\s+(.*)$/.exec(raw);
      if (bullet) return { kind: 'bullet', text: bullet[1]?.trim() ?? '' };
      const line = raw.trim();
      // An edited title or date line sits at the same position as before: it stays a title or date line.
      const same = before[i];
      const kind = kinds.get(line) ?? (same && same.kind !== 'bullet' ? same.kind : 'text');
      return { kind, text: line };
    })
    .filter((line) => line.text);
}

/** Plain text of the whole resume: the .txt download, and what the job match is measured on. */
export function resumeToText(resume: Resume): string {
  const header = [resume.name, resume.headline, ...resume.contact].filter((line) => line.trim()).join('\n');
  const sections = filledSections(resume).map((s) => `${s.heading.toUpperCase()}\n${linesToText(s.lines)}`);
  return `${[header, ...sections].filter(Boolean).join('\n\n')}\n`;
}

/** "Alex-Morgan-Resume-QA-Engineer.docx": letters and digits of any alphabet, nothing a file system refuses. */
export function resumeFileName(resume: Resume, jobTitle: string, extension: string): string {
  const clean = (text: string) => text.match(/[\p{L}\p{M}\p{N}]+/gu)?.join('-') ?? '';
  const base = [clean(resume.name), 'Resume', clean(jobTitle)].filter(Boolean).join('-').slice(0, 90);
  return `${base.replace(/-+$/, '')}.${extension}`;
}
