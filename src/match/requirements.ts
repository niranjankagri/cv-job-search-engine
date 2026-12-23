/**
 * How much a posting needs each skill it names: mandatory, preferred, only mentioned, or explicitly unnecessary.
 *
 * "Java and Selenium are required, Kubernetes is a plus. No experience with Ruby is required." holds three different
 * statements. The reader walks through the text in four steps:
 * 1. headings ("Requirements", "Nice to have:") set what the lines below them mean;
 * 2. a sentence is cut at "but", "while", ... because its halves often say opposite things;
 * 3. negated parts ("no ... required") are taken out first, or "required" would win;
 * 4. the rest is cut at commas and "and"; a part without a cue word takes the one that governs it: a cue in front
 *    ("must have A, B") covers what follows, a cue behind ("A, B are required") covers what came before.
 * A skill without any cue is "mentioned": the posting names it but does not say it is required.
 */
import { skillMatcher } from '../knowledge';
import { normalizeText } from '../knowledge/term-matcher';
import { quote } from './sentences';

export type Necessity = 'mandatory' | 'preferred' | 'mentioned' | 'unnecessary';

export interface SkillRequirement {
  readonly name: string;
  readonly necessity: Necessity;
  /** The sentence that says so. */
  readonly evidence: string;
}

const NEED = 'required|needed|necessary|expected|a requirement|erforderlich|n[öo]tig|notwendig';
const NEGATED_REGIONS = [
  new RegExp(
    `\\b(?:no|keine?)\\b[^.;,]{0,25}\\b(?:experience|knowledge|background|skills?|expertise|proficiency|erfahrung|kenntnisse)\\b[^.;]{0,90}?\\b(?:${NEED})\\b`,
    'gi',
  ),
  new RegExp(`\\b(?:no|keine?)\\b[^.;,]{0,40}\\b(?:${NEED})\\b`, 'gi'),
];
const OPTIONAL_WORDS =
  'nice[- ]to[- ]haves?|good to have|preferred|preferably|desirable|desired|optional(?:ly)?|(?:a|an|big|strong|definite|huge|major|real)\\s+(?:plus|bonus|advantage|asset)|plus points?|bonus(?: points?)?|advantageous|beneficial|would be (?:great|nice|helpful|good)|ideally|von vorteil|w[üu]nschenswert|idealerweise|meriterande';

const NOT_REQUIRED_BUT_WELCOME = new RegExp(
  `\\bnot\\s+(?:strictly\\s+)?(?:${NEED}|mandatory|essential)\\b.{0,20}\\bbut\\b.{0,40}\\b(?:${OPTIONAL_WORDS}|plus|helpful|welcome)\\b`,
  'i',
);

/** Tried in this order: the first that fits decides. */
const CUES: ReadonlyArray<[Exclude<Necessity, 'mentioned'>, RegExp]> = [
  ['preferred', /\b(?:not|isn't|aren't)\s+(?:strictly\s+|absolutely\s+)?(?:mandatory|essential|a must)\b/i],
  ['unnecessary', new RegExp(`(?:\\bnot|n't|\\bnicht)\\s+(?:strictly\\s+|absolutely\\s+)?(?:${NEED})\\b`, 'i')],
  ['unnecessary', /\b(?:do not|don't|does not|doesn't|will not|won't)\s+(?:need|require|have to (?:know|have))\b/i],
  ['preferred', new RegExp(`\\b(?:${OPTIONAL_WORDS})\\b`, 'i')],
  [
    'mandatory',
    /\b(?:required|requires?|requirements?|mandatory|must[- ]haves?|must (?:have|know|be)|(?:is|are) (?:a|an absolute) must|essential|necessary|you(?:'ll| will)? need|we need|needed|erforderlich|voraussetzung|zwingend|krav)\b/i,
  ],
];

const HEADINGS: ReadonlyArray<[Necessity, RegExp]> = [
  [
    'preferred',
    /^(?:nice[- ]to[- ]haves?|good to have|preferred|desirable|optional|bonus|pluses|it(?:'s| is| would be) a (?:plus|bonus)|meriterande|von vorteil|wünschenswert)\b/i,
  ],
  [
    'mandatory',
    /^(?:(?:minimum|basic|key|job|core|main)\s+)?(?:requirements?|qualifications|must[- ]haves?|required\b|essential\b|mandatory|what you(?:'ll| will)? need|anforderungen|voraussetzungen|krav\b)/i,
  ],
  [
    'mentioned',
    /^(?:(?:key|your|main|the)\s+)*(?:responsibilit|duties|tasks|role\b|mission|benefits|perks|what (?:you(?:'ll| will)? (?:do|get|bring)|we offer)|we offer|about\b|who we are|(?:our |tech )?stack|technologies|how to apply|aufgaben|wir bieten|ihre aufgaben)/i,
  ],
];

interface Piece {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function cut(text: string, at: RegExp, base = 0): Piece[] {
  const pieces: Piece[] = [];
  let start = 0;
  for (const match of text.matchAll(at)) {
    pieces.push({ start: base + start, end: base + match.index, text: text.slice(start, match.index) });
    start = match.index + match[0].length;
  }
  pieces.push({ start: base + start, end: base + text.length, text: text.slice(start) });
  return pieces.filter((piece) => piece.text.trim());
}

/** What one line says when it is a heading; undefined for ordinary text. */
function headingNecessity(line: string): Necessity | undefined {
  const text = line.replace(/^[#*\s]+/, '').trim();
  if (text.length > 60 || (/[.!?,]$/.test(text) && !text.endsWith(':'))) return undefined;
  return HEADINGS.find(([, regex]) => regex.test(text))?.[0];
}

function cueOf(text: string): { necessity: Necessity; index: number } | undefined {
  for (const [necessity, regex] of CUES) {
    const match = regex.exec(text);
    if (match) return { necessity, index: match.index };
  }
  return undefined;
}

/** Explicit statements beat a mere mention, and "required" beats "a plus" when a posting says both. */
const RANK: Readonly<Record<Necessity, number>> = { mandatory: 3, preferred: 2, unnecessary: 1, mentioned: 0 };

type Hit = ReturnType<ReturnType<typeof skillMatcher>['occurrences']>[number];

/** Necessity of every hit in one clause (a sentence, or the half of one). */
function readClause(clause: Piece, hits: readonly Hit[], fallback: Necessity): Map<Hit, Necessity> {
  const result = new Map<Hit, Necessity>();
  // "Not required, but helpful" only makes sense as a whole.
  if (NOT_REQUIRED_BUT_WELCOME.test(clause.text)) return new Map(hits.map((hit) => [hit, 'preferred']));
  let rest = clause.text;
  for (const regex of NEGATED_REGIONS) {
    rest = rest.replace(regex, (region: string, offset: number) => {
      const from = clause.start + offset;
      for (const hit of hits) if (hit.index >= from && hit.index < from + region.length) result.set(hit, 'unnecessary');
      return ' '.repeat(region.length);
    });
  }
  const pieces = cut(rest, /,|\band\b|\bor\b|\bund\b|\boder\b|\boch\b/gi, clause.start).map((piece) => {
    const own = hits.filter((hit) => !result.has(hit) && hit.index >= piece.start && hit.index < piece.end);
    const cue = cueOf(piece.text);
    const leads = cue !== undefined && (own[0] === undefined || piece.start + cue.index < own[0].index);
    return { own, cue, leads };
  });
  pieces.forEach(({ own, cue }, i) => {
    let necessity = cue?.necessity;
    if (!necessity) {
      const before = pieces
        .slice(0, i)
        .reverse()
        .find((p) => p.cue);
      const after = pieces.slice(i + 1).find((p) => p.cue);
      if (before?.leads) necessity = before.cue?.necessity;
      else if (after && (!after.leads || after.own.length === 0)) necessity = after.cue?.necessity;
    }
    for (const hit of own) result.set(hit, necessity ?? fallback);
  });
  return result;
}

/** All dictionary skills of a posting with their necessity, in order of first appearance. */
export function skillRequirements(title: string, tags: readonly string[], description: string): SkillRequirement[] {
  const found = new Map<string, SkillRequirement>();
  const note = (name: string, necessity: Necessity, evidence: string) => {
    const known = found.get(name);
    if (!known || RANK[necessity] > RANK[known.necessity])
      found.set(name, { name, necessity, evidence: quote(evidence.trim()) });
  };
  for (const text of [title, tags.join(', ')])
    for (const hit of skillMatcher().find(text)) note(hit.name, 'mentioned', text);

  const text = normalizeText(description);
  const hits = skillMatcher().occurrences(text);
  let mode: Necessity = 'mentioned';
  for (const line of cut(text, /\n|•/g)) {
    const lineHits = hits.filter((hit) => hit.index >= line.start && hit.index < line.end);
    const heading = lineHits.length === 0 ? headingNecessity(line.text) : undefined;
    if (heading) {
      mode = heading;
      continue;
    }
    if (lineHits.length === 0) continue;
    for (const sentence of cut(line.text, /(?:[.!?](?=\s|$)|;)/g, line.start)) {
      const inside = lineHits.filter((hit) => hit.index >= sentence.start && hit.index < sentence.end);
      if (inside.length === 0) continue;
      const halves = cut(sentence.text, /\b(?:but|however|while|whereas|although)\b/gi, sentence.start);
      // "Not required, but a plus": the second half names no skill, so it belongs to the first.
      const complete = halves.every((half) => inside.some((hit) => hit.index >= half.start && hit.index < half.end));
      for (const clause of complete ? halves : [sentence]) {
        const own = inside.filter((hit) => hit.index >= clause.start && hit.index < clause.end);
        for (const [hit, necessity] of readClause(clause, own, mode)) note(hit.name, necessity, sentence.text);
      }
    }
  }
  return [...found.values()];
}
