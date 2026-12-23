/**
 * CV section lines -> typed resume lines.
 *
 * Nothing is dropped or reworded here. The work is to tell titles, dates and bullets apart, and to put bullets back
 * together that a PDF broke over several lines. When a line is unclear it stays plain text, in its place.
 */
import { hasDateRange, withoutDateRanges } from './experience-dates';
import type { ResumeLine } from '../resume/resume';

const MARKER = /^[•\-*–·▪●◦‣]\s+/;

const isMarked = (line: string): boolean => MARKER.test(line);

/** Could line `i` begin something new, or is it the rest of a line that was too long for the page? */
function startsFresh(lines: readonly string[], i: number): boolean {
  const line = lines[i] ?? '';
  const previous = lines[i - 1];
  if (/^[\p{Ll},;)&]/u.test(line)) return false;
  return previous === undefined || /[.!?:]$/.test(previous) || previous.length < 70;
}

/** Bullets, their wrapped continuation lines, and plain text: for projects, education, certifications, ... */
export function plainLines(lines: readonly string[]): ResumeLine[] {
  const result: ResumeLine[] = [];
  lines.forEach((line, i) => {
    const last = result.at(-1);
    if (isMarked(line)) result.push({ kind: 'bullet', text: line.replace(MARKER, '').trim() });
    else if (last && !startsFresh(lines, i)) result[result.length - 1] = { ...last, text: `${last.text} ${line}` };
    else result.push({ kind: 'text', text: line });
  });
  return result;
}

/** Title and date lines of the experience section, by line index. */
function findEntryLines(lines: readonly string[]): Map<number, 'entry' | 'detail'> {
  const kinds = new Map<number, 'entry' | 'detail'>();
  const usesMarkers = lines.some(isMarked);
  const free = (i: number) => {
    const line = lines[i];
    return line !== undefined && !isMarked(line) && !kinds.has(i) && !hasDateRange(line);
  };
  const isDateOnly = (line: string) => withoutDateRanges(line).replace(/[^\p{L}]/gu, '').length < 4;
  const dateLines = lines.flatMap((line, i) =>
    !isMarked(line) && line.length <= 120 && hasDateRange(line) ? [i] : [],
  );
  // Some CVs put the dates above the title: then the first job starts with its dates.
  const datesFirst = dateLines[0] === 0 && isDateOnly(lines[0] ?? '');

  for (const i of dateLines) {
    const dateOnly = isDateOnly(lines[i] ?? '');
    kinds.set(i, dateOnly ? 'detail' : 'entry');
    if (datesFirst) {
      if (dateOnly && free(i + 1)) kinds.set(i + 1, 'entry');
      continue;
    }
    const isTitleLike = (j: number) =>
      free(j) && (lines[j]?.length ?? 0) <= 80 && !/[.;,]$/.test(lines[j] ?? '') && startsFresh(lines, j);
    // The title is the line above the dates. A second title line (company, then role) is only recognisable when
    // the CV marks its bullets; without marks it could just as well be the last line of the job above.
    const above = dateOnly ? free(i - 1) : usesMarkers && isTitleLike(i - 1);
    if (!above) continue;
    kinds.set(i - 1, 'entry');
    if (dateOnly && usesMarkers && isTitleLike(i - 2)) kinds.set(i - 2, 'entry');
  }
  return kinds;
}

export function experienceLines(lines: readonly string[]): ResumeLine[] {
  const entries = findEntryLines(lines);
  if (entries.size === 0) return plainLines(lines);
  const usesMarkers = lines.some(isMarked);
  const result: ResumeLine[] = [];
  let block: string[] = [];
  const flush = () => {
    // Without bullet signs, each line under a job is one item of what the person did there.
    result.push(...plainLines(block).map((l) => (usesMarkers ? l : { ...l, kind: 'bullet' as const })));
    block = [];
  };
  lines.forEach((line, i) => {
    const kind = entries.get(i);
    if (!kind) {
      block.push(line);
      return;
    }
    flush();
    result.push({ kind, text: line });
  });
  flush();
  return result;
}
