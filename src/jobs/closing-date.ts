/** The closing date a posting names in its text. Only full dates that cannot be misread: "03/04/2026" is left alone. */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NAME = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DATE = `(?:(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})(?:st|nd|rd|th)?\\s+${NAME},?\\s+(\\d{4})|${NAME}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4}))`;
const CLOSING = new RegExp(
  `(?:closing date|application deadline|applications? close[sd]?(?: on)?|deadline(?: for applications?| to apply)?|apply (?:by|before|until|no later than))(?:\\s+is)?\\s*:?\\s*(?:on\\s+)?(?:\\w+day,?\\s+)?${DATE}`,
  'i',
);

/** ISO date-time of the end of that day. */
export function closingDateIn(text: string): string | undefined {
  const match = CLOSING.exec(text);
  if (!match) return undefined;
  const [, year, month, date, d1, m1, y1, m2, d2, y2] = match;
  const [y, m, d] = year
    ? [Number(year), Number(month), Number(date)]
    : [Number(y1 ?? y2), MONTHS.indexOf((m1 ?? m2 ?? '').toLowerCase()) + 1, Number(d1 ?? d2)];
  const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59));
  // "31 February" would silently become March.
  return end.getUTCMonth() === m - 1 && end.getUTCDate() === d ? end.toISOString() : undefined;
}
