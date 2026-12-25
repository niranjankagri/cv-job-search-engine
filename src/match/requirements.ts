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
 *
 * Skills joined by "or" are one requirement with alternatives (match/skill-groups.ts): whoever has Java meets "Java or
 * Ruby" completely.
 */
import { skillMatcher } from '../knowledge';
import { normalizeText } from '../knowledge/term-matcher';
import { quote } from './sentences';
import { ONE_IS_ENOUGH, groupsIn, type Alternatives } from './skill-groups';

export type Necessity = 'mandatory' | 'preferred' | 'mentioned' | 'unnecessary';

export interface SkillRequirement {
  readonly name: string;
  readonly necessity: Necessity;
  /** The sentence that says so. */
  readonly evidence: string;
}

/** One thing a posting asks for: a single skill, or some out of several. */
export interface RequirementUnit {
  readonly skills: readonly string[];
  /** How many of the skills are enough. */
  readonly needed: number;
  /** "or equivalent": another skill of the same kind counts as well. */
  readonly open: boolean;
  readonly necessity: Necessity;
  readonly evidence: string;
}

export interface Requirements {
  /** Every skill with its necessity, in order of first appearance. */
  readonly skills: readonly SkillRequirement[];
  /** The same, as the posting means it: alternatives in one unit. Unnecessary skills are not in it. */
  readonly units: readonly RequirementUnit[];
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

/** Notices ask for nothing: "We retain candidate information as long as necessary", "Export Administration Regulations". */
const LEGAL_NOTICE =
  /\bwe\b[^.]{0,40}\b(?:retain|process|store|collect|use|keep)\b[^.]{0,30}\b(?:candidate|applicant|personal|your)\w*\s+(?:personal )?(?:information|data)\b|\bexport administration regulations?\b/i;

/** Not after "e.g." and the like. */
const SENTENCE_END = /(?:(?<!\b(?:e\.\s?g|i\.\s?e|z\.\s?b))[.!?](?=\s|$)|;)/gi;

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

/** A group of alternatives as a requirement; undefined when the posting says that they are not needed. */
function unitOf(
  { hits, needed, open }: Alternatives<Hit>,
  necessities: ReadonlyMap<Hit, Necessity>,
  sentence: string,
): RequirementUnit | undefined {
  const stated = hits.map((hit) => necessities.get(hit) ?? 'mentioned');
  if (stated.includes('unnecessary')) return undefined;
  const necessity = stated.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
  const skills = [...new Set(hits.map((hit) => hit.name))];
  return { skills, needed: Math.min(needed, skills.length), open, necessity, evidence: quote(sentence.trim()) };
}

/** Single skills and groups of alternatives as units, without saying the same thing twice. */
function unitsOf(
  skills: ReadonlyMap<string, SkillRequirement>,
  singles: ReadonlyMap<string, SkillRequirement>,
  groups: readonly RequirementUnit[],
): RequirementUnit[] {
  // "Java is a must" makes "Java or Python" elsewhere pointless; a mere mention of Java does not.
  const alone = (name: string, group: RequirementUnit): boolean => {
    const single = singles.get(name);
    if (!single) return false;
    const [own, shared] = [RANK[single.necessity], RANK[group.necessity]];
    return single.necessity === 'mentioned' ? own > shared : own >= shared;
  };
  const byKey = new Map<string, RequirementUnit>();
  /** Alternatives to a skill that is asked for anyway: not a requirement unless named on their own. */
  const settled = new Set<string>();
  for (const group of groups) {
    if (group.needed === 1 && group.skills.some((name) => alone(name, group))) {
      group.skills.forEach((name) => settled.add(name));
      continue;
    }
    const key = `${[...group.skills].sort().join('|')}#${group.needed}`;
    const known = byKey.get(key);
    if (!known || RANK[group.necessity] > RANK[known.necessity]) byKey.set(key, group);
  }
  const units: RequirementUnit[] = [];
  const placed = new Set<RequirementUnit>();
  for (const { name, necessity, evidence } of skills.values()) {
    const own = [...byKey.values()].filter((group) => group.skills.includes(name));
    for (const group of own) {
      if (!placed.has(group)) units.push(group);
      placed.add(group);
    }
    if (own.length === 0 && necessity !== 'unnecessary' && (singles.has(name) || !settled.has(name)))
      units.push({ skills: [name], needed: 1, open: false, necessity, evidence });
  }
  return units;
}

/** What a posting asks for: all dictionary skills with their necessity, and which of them are alternatives. */
export function readRequirements(title: string, tags: readonly string[], description: string): Requirements {
  const found = new Map<string, SkillRequirement>();
  /** The skills named outside a group of alternatives. */
  const singles = new Map<string, SkillRequirement>();
  const groups: RequirementUnit[] = [];
  const noteIn = (map: Map<string, SkillRequirement>, name: string, necessity: Necessity, evidence: string) => {
    const known = map.get(name);
    if (!known || RANK[necessity] > RANK[known.necessity])
      map.set(name, { name, necessity, evidence: quote(evidence.trim()) });
  };
  const note = (name: string, necessity: Necessity, evidence: string, inGroup = false) => {
    noteIn(found, name, necessity, evidence);
    if (!inGroup) noteIn(singles, name, necessity, evidence);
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
    const sentences = cut(line.text, SENTENCE_END, line.start);
    for (const [i, sentence] of sentences.entries()) {
      const inside = lineHits.filter((hit) => hit.index >= sentence.start && hit.index < sentence.end);
      if (inside.length === 0 || LEGAL_NOTICE.test(sentence.text)) continue;
      // "Java, Ruby. Either language is sufficient."
      const next = sentences[i + 1];
      const nextNamesNone = next && !lineHits.some((hit) => hit.index >= next.start && hit.index < next.end);
      const alternatives = groupsIn(sentence, inside, !!nextNamesNone && ONE_IS_ENOUGH.test(next.text));
      const necessities = new Map<Hit, Necessity>();
      const halves = cut(sentence.text, /\b(?:but|however|while|whereas|although)\b/gi, sentence.start);
      // "Not required, but a plus": the second half names no skill, so it belongs to the first.
      const complete = halves.every((half) => inside.some((hit) => hit.index >= half.start && hit.index < half.end));
      for (const clause of complete ? halves : [sentence]) {
        const own = inside.filter((hit) => hit.index >= clause.start && hit.index < clause.end);
        for (const [hit, necessity] of readClause(clause, own, mode)) necessities.set(hit, necessity);
      }
      const grouped = new Set<Hit>();
      for (const group of alternatives) {
        const unit = unitOf(group, necessities, sentence.text);
        if (!unit) continue;
        groups.push(unit);
        group.hits.forEach((hit) => grouped.add(hit));
      }
      for (const [hit, necessity] of necessities) note(hit.name, necessity, sentence.text, grouped.has(hit));
    }
  }
  return { skills: [...found.values()], units: unitsOf(found, singles, groups) };
}

/** All dictionary skills of a posting with their necessity, in order of first appearance. */
export const skillRequirements = (
  title: string,
  tags: readonly string[],
  description: string,
): readonly SkillRequirement[] => readRequirements(title, tags, description).skills;
