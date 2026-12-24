/**
 * Lines of a CV as sentences of a letter. A CV says "Built a framework for 3 apps; trained the team", a letter says
 * "I built a framework for 3 apps". Only the grammar changes: every fact stays as the CV has it, and what cannot be
 * turned into a sentence safely is introduced instead of rewritten.
 */

/** Past forms that do not end in "-ed". */
const IRREGULAR =
  /^(?:built|led|wrote|ran|cut|set|made|grew|taught|won|drove|kept|held|brought|took|gave|sold|bought|found|began|became|oversaw|spoke|met|put|rebuilt|rewrote|sent|shot|spent|stood|told|understood)$/i;
/** End in "-ed" and are no past forms of a verb. */
const NOT_A_VERB =
  /^(?:need|speed|seed|feed|embed|hundred|shared|advanced|detailed|automated|distributed|related|limited)$/i;

const isPastVerb = (word: string): boolean =>
  IRREGULAR.test(word) || (/^[a-z-]+ed$/i.test(word) && !NOT_A_VERB.test(word));

/** "Tests" becomes "tests"; "API", "Playwright-based" and "SQL" stay. */
function lowerFirst(text: string, keepNames: boolean): string {
  const [first = ''] = text.split(/\s/);
  const isName = /[A-Z0-9].*[A-Z0-9]|\d/.test(first) || (keepNames && /^[A-Z]/.test(first));
  return isName ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

/** The first statement of a line: a letter does not repeat whole bullets. */
export function mainPart(line: string, max = 150): string {
  const [first = line] = line.trim().split(/;\s|(?<=[a-z0-9)])\.\s/);
  const plain = first.replace(/[\s.,;:]+$/, '');
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max).lastIndexOf(', ');
  // Without a natural end the whole statement stays: half of one could say something else.
  return cut > 50 ? plain.slice(0, cut) : plain;
}

/** `isName`: whether a word is a known product or skill, which keeps its capital. */
export function asSentence(line: string, isName: (word: string) => boolean = () => false): string {
  const text = mainPart(line);
  const [first = '', second = ''] = text.split(/\s+/);
  if (/^i\b/i.test(first)) return `${text}.`;
  if (/^(?:successfully|also|regularly|independently|personally)$/i.test(first) && isPastVerb(second))
    return `I ${lowerFirst(text, false)}.`;
  if (isPastVerb(first)) return `I ${lowerFirst(text, false)}.`;
  if (/^responsible\b/i.test(first)) return `I was ${lowerFirst(text, false)}.`;
  return `My work has included ${lowerFirst(text, isName(first))}.`;
}

/** The employer in "QA Engineer, Northwind Software (Pune)"; undefined when it is not clear which part it is. */
export function employerOf(heading: string, title: string | undefined): string | undefined {
  if (!title) return undefined;
  const parts = heading
    .split(/\s*[,|]\s*|\s+[-–—]\s+|\s+at\s+/)
    .map((part) => part.replace(/\s*\(.*\)\s*$/, '').trim())
    .filter(Boolean);
  const at = parts.findIndex((part) => part.toLowerCase().includes(title.toLowerCase()));
  const other = at === -1 ? undefined : (parts[at + 1] ?? parts[at - 1]);
  return other && other.length <= 45 && !/\d{4}/.test(other) ? other : undefined;
}
