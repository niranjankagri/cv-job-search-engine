/** The common form that both writers (Word and PDF) print: a list of styled paragraphs. */
import { filledSections, type LineKind, type Resume } from './resume';

export type BlockKind = 'title' | 'subtitle' | 'contact' | 'heading' | 'paragraph' | LineKind;

export interface TextBlock {
  readonly kind: BlockKind;
  readonly text: string;
}

const block =
  (kind: BlockKind) =>
  (text: string): TextBlock => ({ kind, text });

export const resumeBlocks = (resume: Resume): TextBlock[] =>
  [
    { kind: 'title' as const, text: resume.name },
    { kind: 'subtitle' as const, text: resume.headline },
    ...resume.contact.map(block('contact')),
    ...filledSections(resume).flatMap((section) => [
      { kind: 'heading' as const, text: section.heading },
      ...section.lines,
    ]),
  ].filter((item) => item.text.trim());

/** Letters are plain paragraphs; an empty line separates them, a single line break stays one. */
export const letterBlocks = (text: string): TextBlock[] =>
  text.split(/\n\s*\n/).flatMap((paragraph) => {
    const lines = paragraph
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return lines.map((line, i) => ({
      kind: i === lines.length - 1 ? ('paragraph' as const) : ('contact' as const),
      text: line,
    }));
  });
