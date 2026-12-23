/**
 * What a posting says about visa sponsorship, relocation help and the right to work, always with the sentence it says
 * it in. Silence is "unknown", never "no", and a posting that says both is "conflicting": the person has to ask.
 */
import { parsePlace, type Place } from './place';
import { quote, sentencesOf } from './sentences';

export type StatementStatus = 'available' | 'unavailable' | 'unknown' | 'conflicting';

export interface Statement {
  readonly status: StatementStatus;
  readonly evidence: readonly string[];
}

const NEGATIVE = /\b(?:no|not|unable|cannot|can't|don't|doesn't|won't|without|neither|unfortunately|kein\w*)\b/i;

const VISA_TOPIC =
  /\bvisa\s+(?:sponsor\w*|support|assist\w*|process\w*|application|help)|\b(?:sponsor\w*|support|assist\w*|help|handle|provide|offer|arrange)\b[^.\n]{0,40}\b(?:visas?|work permits?|blue card)\b|\b(?:employment|immigration|work) sponsorship\b|\bsponsorship (?:is|for|available|provided|offered|will|not)\b|\b(?:able|unable) to sponsor\b/i;
const RELOCATION_TOPIC =
  /\brelocation\s+(?:package|assistance|support|bonus|budget|allowance|help|service\w*|costs?|expenses?|is|will|provided|available|offered)|\b(?:help|support|assist\w*|cover|offer|provide|pay)\b[^.\n]{0,40}\brelocat\w+/i;

function read(sentences: readonly string[], topic: RegExp): Statement {
  const about = sentences.filter((sentence) => topic.test(sentence));
  const negative = about.filter((sentence) => NEGATIVE.test(sentence));
  const evidence = about.slice(0, 3).map((sentence) => quote(sentence));
  if (about.length === 0) return { status: 'unknown', evidence: [] };
  if (negative.length === 0) return { status: 'available', evidence };
  return { status: negative.length === about.length ? 'unavailable' : 'conflicting', evidence };
}

export interface WorkRight {
  /** Where the person must already be allowed to work. Unknown place: the posting does not say. */
  readonly place: Place;
  readonly citizenship: boolean;
  readonly evidence: string;
}

const AUTHORISED =
  /\b(?:authori[sz]ed|authori[sz]ation|eligible|eligibility|right|entitled|legally (?:allowed|able)|permission|permit)\b[^.\n]{0,25}\bto work\b|\b(?:valid|existing) (?:work permit|work visa|work authori[sz]ation)\b|\bwork authori[sz]ation (?:is )?required\b/i;
const CITIZENSHIP =
  /\b(?:citizens?|citizenship|nationals?|green card|permanent residents?|security clearance)\b[^.\n]{0,50}\b(?:only|required|must|needed)\b|\b(?:only|must be|requires?|required)\b[^.\n]{0,40}\b(?:citizens?|citizenship|nationals?|green card|permanent residents?|security clearance)\b/i;

export interface PostingStatements {
  readonly visa: Statement;
  readonly relocation: Statement;
  readonly workRight?: WorkRight;
}

export function readStatements(description: string): PostingStatements {
  const sentences = sentencesOf(description);
  const citizen = sentences.find((sentence) => CITIZENSHIP.test(sentence));
  const authorised = citizen ?? sentences.find((sentence) => AUTHORISED.test(sentence) && !/\bno\b/i.test(sentence));
  return {
    visa: read(sentences, VISA_TOPIC),
    relocation: read(sentences, RELOCATION_TOPIC),
    ...(authorised
      ? {
          workRight: { place: parsePlace(authorised), citizenship: citizen !== undefined, evidence: quote(authorised) },
        }
      : {}),
  };
}
