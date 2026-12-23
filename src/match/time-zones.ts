/**
 * Working hours a posting insists on ("CET +/- 2 hours", "overlap with EST"), as hours from UTC. Only explicit
 * statements count; a company that merely sits somewhere has not asked for its time zone.
 */
import { quote, sentencesOf } from './sentences';

const ZONES: Readonly<Record<string, number>> = {
  GMT: 0,
  UTC: 0,
  WET: 0,
  BST: 1,
  CET: 1,
  CEST: 2,
  EET: 2,
  IST: 5.5,
  SGT: 8,
  AEST: 10,
  EST: -5,
  EDT: -4,
  ET: -5,
  CST: -6,
  MST: -7,
  PST: -8,
  PDT: -7,
  PT: -8,
};
const ZONE = new RegExp(`\\b(${Object.keys(ZONES).join('|')})\\b(?:\\s?([+-]\\d{1,2})(?!\\d))?`);
const TOPIC = /\b(?:time ?zones?|overlap\w*|working hours|core hours|business hours|hours of|\+\/-|±)/i;

export interface TimeZoneDemand {
  /** Hours from UTC. */
  readonly offset: number;
  readonly evidence: string;
}

export function timeZoneDemand(description: string): TimeZoneDemand | undefined {
  for (const sentence of sentencesOf(description)) {
    const match = TOPIC.test(sentence) ? ZONE.exec(sentence) : null;
    const base = match?.[1] ? ZONES[match[1]] : undefined;
    if (base !== undefined) return { offset: base + Number(match?.[2] ?? 0), evidence: quote(sentence) };
  }
  return undefined;
}

/** Hours between the zone a posting asks for and the range the person can work in; 0 when it is inside. */
export const hoursOutside = (offset: number, range: { from: number; to: number }): number =>
  Math.max(0, range.from - offset, offset - range.to);
