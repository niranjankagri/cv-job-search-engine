/**
 * Years of work experience from the date ranges in a CV's experience section.
 *
 * Reads ranges such as "Jan 2019 - Present", "03/2017 – 05/2020", "2015 - 2018", "Sept. 2020 to Dec 2022",
 * "seit 04/2021" (German), merges overlapping ranges (two jobs at once count once) and adds up the months.
 */

const MONTHS: Readonly<Record<string, number>> = {
  jan: 0,
  january: 0,
  januar: 0,
  janvier: 0,
  enero: 0,
  feb: 1,
  february: 1,
  februar: 1,
  febrero: 1,
  fev: 1,
  fév: 1,
  mar: 2,
  march: 2,
  mär: 2,
  maerz: 2,
  märz: 2,
  mars: 2,
  marzo: 2,
  apr: 3,
  april: 3,
  avril: 3,
  abril: 3,
  may: 4,
  mai: 4,
  mayo: 4,
  jun: 5,
  june: 5,
  juni: 5,
  juin: 5,
  junio: 5,
  jul: 6,
  july: 6,
  juli: 6,
  juillet: 6,
  julio: 6,
  aug: 7,
  august: 7,
  aout: 7,
  août: 7,
  agosto: 7,
  sep: 8,
  sept: 8,
  september: 8,
  septembre: 8,
  septiembre: 8,
  oct: 9,
  october: 9,
  okt: 9,
  oktober: 9,
  octobre: 9,
  octubre: 9,
  nov: 10,
  november: 10,
  novembre: 10,
  noviembre: 10,
  dec: 11,
  december: 11,
  dez: 11,
  dezember: 11,
  déc: 11,
  decembre: 11,
  décembre: 11,
  diciembre: 11,
};

const MONTH_NAME = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join('|');
/** One date: "Jan 2019", "January, 2019", "01/2019", "1.2019", "2019-01", or a bare year "2019". */
const DATE = `(?:(?:${MONTH_NAME})\\.?,?\\s+\\d{4}|\\d{1,2}[/.]\\d{4}|\\d{4}-\\d{2}(?!\\d)|\\d{4})`;
const NOW = "(?:present|current|currently|now|today|ongoing|date|heute|aktuell|jetzt|actualidad|présent|aujourd'hui)";
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|until|till|bis|a|au|hasta)\\s*(${DATE}|${NOW})`, 'giu');
const SINCE = new RegExp(`(?:since|seit|depuis|desde)\\s+(${DATE})`, 'giu');

/** Month index since year 0 (year * 12 + month), or undefined for something that is not a date. */
export function parseMonth(text: string, isEnd: boolean): number | undefined {
  const t = text.trim().toLowerCase();
  let m = /^(\p{L}+)\.?,?\s+(\d{4})$/u.exec(t);
  if (m?.[1] && m[2]) {
    const month = MONTHS[m[1]];
    return month === undefined ? undefined : Number(m[2]) * 12 + month;
  }
  m = /^(\d{1,2})[/.](\d{4})$/.exec(t);
  if (m?.[1] && m[2]) {
    const month = Number(m[1]) - 1;
    return month >= 0 && month < 12 ? Number(m[2]) * 12 + month : undefined;
  }
  m = /^(\d{4})-(\d{2})$/.exec(t);
  if (m?.[1] && m[2]) {
    const month = Number(m[2]) - 1;
    return month >= 0 && month < 12 ? Number(m[1]) * 12 + month : undefined;
  }
  m = /^(\d{4})$/.exec(t);
  // A bare year: from January, or to December when it ends a range ("2015 - 2018" is four years).
  if (m?.[1]) return Number(m[1]) * 12 + (isEnd ? 11 : 0);
  return undefined;
}

export interface Interval {
  readonly start: number;
  /** Inclusive. */
  readonly end: number;
}

const plausibleYear = (month: number, now: number): boolean => month >= 1950 * 12 && month <= now + 1;

/** All employment ranges found in `text`, as month intervals. Ranges that end before they start are skipped. */
export function findIntervals(text: string, today: Date = new Date()): Interval[] {
  const now = today.getFullYear() * 12 + today.getMonth();
  const intervals: Interval[] = [];
  const add = (start: number | undefined, end: number | undefined) => {
    if (start === undefined || end === undefined) return;
    if (!plausibleYear(start, now) || end < start) return;
    intervals.push({ start, end: Math.min(end, now) });
  };
  for (const match of text.matchAll(RANGE)) {
    const [, from = '', to = ''] = match;
    const isNow = new RegExp(`^${NOW}$`, 'iu').test(to.trim());
    add(parseMonth(from, false), isNow ? now : parseMonth(to, true));
  }
  for (const match of text.matchAll(SINCE)) add(parseMonth(match[1] ?? '', false), now);
  return intervals;
}

/** Does the text name a period ("Mar 2021 - Present", "since 2019")? */
export const hasDateRange = (text: string): boolean => withoutDateRanges(text) !== text;

export const withoutDateRanges = (text: string): string => text.replace(RANGE, '').replace(SINCE, '');

/** Total months covered by the intervals, overlaps counted once. */
export function coveredMonths(intervals: readonly Interval[]): number {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  let total = 0;
  let current: Interval | undefined;
  for (const interval of sorted) {
    if (current && interval.start <= current.end + 1) {
      current = { start: current.start, end: Math.max(current.end, interval.end) };
    } else {
      if (current) total += current.end - current.start + 1;
      current = interval;
    }
  }
  if (current) total += current.end - current.start + 1;
  return total;
}

/** Years of experience, one decimal, capped at 50. */
export function yearsOfExperience(text: string, today: Date = new Date()): number {
  const years = coveredMonths(findIntervals(text, today)) / 12;
  return Math.min(50, Math.round(years * 10) / 10);
}
