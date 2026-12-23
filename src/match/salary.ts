/**
 * Salary text -> numbers. Boards write "$60k - $80k", "45,000-60,000 EUR per year", "USD 70–83/hour".
 * Amounts are compared only within one currency: the app has no exchange rates and does not guess them.
 */
export type SalaryPeriod = 'year' | 'month' | 'week' | 'day' | 'hour';

export interface Salary {
  readonly min: number;
  readonly max: number;
  /** ISO code; undefined when the text does not name a currency. */
  readonly currency?: string;
  readonly period: SalaryPeriod;
  /** Yearly amounts, for comparing: 12 months, 52 weeks, 260 days, 2,080 hours. */
  readonly yearlyMin: number;
  readonly yearlyMax: number;
}

const PER_YEAR: Readonly<Record<SalaryPeriod, number>> = { year: 1, month: 12, week: 52, day: 260, hour: 2080 };
const CODES = /\b(USD|EUR|GBP|INR|SEK|DKK|NOK|CHF|PLN|CAD|AUD|NZD|SGD|JPY|BRL|MXN|ZAR|AED|CZK|HUF|RON)\b/i;
const SYMBOLS: ReadonlyArray<[RegExp, string]> = [
  [/(?:CA|C)\$/, 'CAD'],
  [/(?:AU|A)\$/, 'AUD'],
  [/\$/, 'USD'],
  [/€/, 'EUR'],
  [/£/, 'GBP'],
  [/₹/, 'INR'],
];
const PERIODS: ReadonlyArray<[RegExp, SalaryPeriod]> = [
  [/(?:\/|per|an?|p\.?)\s*(?:hours?|hr|h)\b|hourly/i, 'hour'],
  [/(?:\/|per|a)\s*day\b|daily/i, 'day'],
  [/(?:\/|per|a)\s*week\b|weekly/i, 'week'],
  [/(?:\/|per|a)\s*(?:month|mo)\b|monthly/i, 'month'],
];

export function parseSalary(text: string | undefined): Salary | undefined {
  if (!text) return undefined;
  const found = [...text.matchAll(/(\d[\d.,\s]*\d|\d)\s*(k|lakhs?|lpa)?\b/gi)]
    .map(([, digits = '', unit = '']) => ({
      // "60.000" and "60,000" are thousands; "24.50" is a decimal.
      plain: Number(
        digits
          .replace(/\s/g, '')
          .replace(/[.,](?=\d{3}(?:\D|$))/g, '')
          .replace(',', '.'),
      ),
      factor: /^k$/i.test(unit) ? 1000 : unit ? 100_000 : 1,
    }))
    .filter(({ plain }) => Number.isFinite(plain) && plain > 0);
  const [one, two] = found;
  if (!one || one.plain * Math.max(one.factor, two?.factor ?? 1) < 5) return undefined;
  // "60 - 80k": the unit belongs to both.
  const first = one.plain * (one.factor === 1 && one.plain < 1000 && two ? two.factor : one.factor);
  const second = two ? two.plain * two.factor : first;
  const currency = CODES.exec(text)?.[1]?.toUpperCase() ?? SYMBOLS.find(([symbol]) => symbol.test(text))?.[1];
  const min = Math.min(first, second);
  const max = Math.max(first, second);
  const stated = PERIODS.find(([regex]) => regex.test(text))?.[1];
  const period: SalaryPeriod = stated ?? (max < 250 ? 'hour' : 'year');
  return {
    min,
    max,
    period,
    yearlyMin: min * PER_YEAR[period],
    yearlyMax: max * PER_YEAR[period],
    ...(currency ? { currency } : {}),
  };
}
