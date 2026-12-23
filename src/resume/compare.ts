/** What a tailored resume changed against the CV it was made from, line by line, for the highlighted preview. */
import type { Resume, ResumeLine } from './resume';

export type LineChange = 'same' | 'moved' | 'changed' | 'added';

export interface SectionComparison {
  readonly heading: string;
  readonly lines: ReadonlyArray<ResumeLine & { readonly change: LineChange }>;
  /** Lines of the original that are not here any more. */
  readonly removed: readonly string[];
}

/** Indexes of `a` that also appear in `b` in the same order (longest common subsequence). */
function unmoved(a: readonly string[], b: readonly string[]): Set<number> {
  const width = b.length + 1;
  const best = new Uint16Array((a.length + 1) * width);
  const at = (i: number, j: number) => best[i * width + j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i * width + j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const kept = new Set<number>();
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) {
      kept.add(i);
      i += 1;
      j += 1;
    } else if (at(i + 1, j) >= at(i, j + 1)) i += 1;
    else j += 1;
  }
  return kept;
}

const words = (text: string): Set<string> => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

/** Half of the words are shared: the same line, reworded or extended. */
function alike(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  const common = [...x].filter((word) => y.has(word)).length;
  return common >= Math.min(x.size, y.size) * 0.5 && common > 0;
}

export function compareResumes(original: Resume, current: Resume): SectionComparison[] {
  return current.sections
    .filter((section) => !section.hidden)
    .map((section) => {
      const source = original.sections.find((s) => s.kind === section.kind && s.heading === section.heading);
      const before = (source ?? original.sections.find((s) => s.kind === section.kind))?.lines.map((l) => l.text) ?? [];
      const now = section.lines.map((line) => line.text);
      const kept = unmoved(now, before);
      const gone = before.filter((text) => !now.includes(text));
      const lines = section.lines.map((line, i) => {
        const change: LineChange = kept.has(i)
          ? 'same'
          : before.includes(line.text)
            ? 'moved'
            : gone.some((text) => alike(text, line.text))
              ? 'changed'
              : 'added';
        return { ...line, change };
      });
      const reworded = lines.filter((line) => line.change === 'changed').map((line) => line.text);
      return {
        heading: section.heading,
        lines,
        removed: gone.filter((text) => !reworded.some((other) => alike(text, other))),
      };
    });
}
