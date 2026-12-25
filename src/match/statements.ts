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

export interface HiringLimit {
  /** Where people must live; "anywhere" when the text opens a job to everyone. */
  readonly place: Place;
  readonly evidence: string;
}

const LIVE = String.raw`(?:based|located|resident|residing|reside|live|living|domiciled)`;
/** Each names the place in its first group. */
const HIRES_IN: readonly RegExp[] = [
  new RegExp(
    String.raw`\b(?:must|needs? to|have to|has to|required to|should)\s+(?:currently |already |physically |permanently )?(?:be )?(?:currently |already |physically |permanently )?${LIVE}\s+(?:in|within|inside)\s+([^.;\n]{2,80})`,
    'i',
  ),
  /\b(?:only|exclusively)\s+(?:hir\w+|accept\w*|consider\w*|employ\w*|open|available)\b[^.;\n]{0,50}?\b(?:in|from|within|to)\s+([^.;\n]{2,80})/i,
  /\b(?:hir\w+|accept\w*|consider\w*|open|available|restricted|limited)\s+(?:only |exclusively )?to\s+((?:[^.;\n]{0,40}\b(?:candidates|applicants|residents|people)\b)?[^.;\n]{2,60})/i,
  new RegExp(
    String.raw`\b(?:candidates|applicants|people)\s+(?:${LIVE}\s+)?(?:in|from|within)\s+([^.;\n]{2,60}?)\s+only\b`,
    'i',
  ),
  /\b(?:cannot|can't|unable to|do not|don't)\s+(?:hire|employ)\s+(?:\w+ ){0,3}outside(?: of)?\s+([^.;\n]{2,60})/i,
  /\bremote(?:ly)?\s+(?:from\s+)?(?:within|across|anywhere in|in|from)\s+([^.;\n]{2,60})/i,
];
/** "Location: Remote (Mexico)" as a line of its own. "Remote or Berlin" leaves the choice, so it is no limit. */
const LOCATION_LINE = /^\W*(?:(?:job|work) )?location\W{0,4}:\W*(?=.*\bremote\b)(.{2,80})/i;
/** A line that starts "Remote (LATAM)". */
const REMOTE_LINE = /^\W*(?:fully |100% )?remote\s*\(([^)]{2,60})\)/i;
const REMOTE_AS_CHOICE = /\bremote\s*(?:\bor\b|\/)|(?:\bor\b|\/)\s*remote\b/i;
const HIRES_EVERYWHERE =
  /\b(?:anywhere in the world|work from anywhere(?! in)|remote[- ]?,?\s?worldwide|worldwide remote|(?:candidates|applicants|people) worldwide|from any country|no location restrictions?|location[- ]independent)\b/i;
const NO_LIMIT = /\b(?:not|no need|needn't|don't|doesn't)\b[^.;\n]{0,20}\b(?:need|have|required|must|matter)\b/i;

/** Who a posting accepts by where they live, in its own words. Hours and time zones are another matter. */
export function readHiringLimit(description: string): HiringLimit | undefined {
  const sentences = sentencesOf(description);
  for (const sentence of sentences) {
    if (NO_LIMIT.test(sentence)) continue;
    for (const regex of REMOTE_AS_CHOICE.test(sentence) ? HIRES_IN : [LOCATION_LINE, REMOTE_LINE, ...HIRES_IN]) {
      const where = regex.exec(sentence)?.[1];
      if (!where || /\b(?:time ?zones?|hours|overlap)\b/i.test(where)) continue;
      const place = parsePlace(where);
      if (!place.unknown && !place.anywhere) return { place, evidence: quote(sentence) };
    }
  }
  const open = sentences.find((sentence) => HIRES_EVERYWHERE.test(sentence));
  return open ? { place: parsePlace('Worldwide'), evidence: quote(open) } : undefined;
}

/** Licences that only exist in the United States: nursing compacts and "licensed in all 50 states". */
const US_LICENCE =
  /\bnurse licensure compact\b|\bcompact (?:multi-?\s?state )?(?:rn )?licen[sc]\w*|\brn compact\b|\bmulti-?\s?state (?:rn |nursing |compact )?(?:licen[sc]\w*|privileges?)\b|\b(?:50|fifty)[- ]state licen[sc]\w*|\blicen[sc]ed in all (?:50|fifty) states\b/i;

export interface LicenceDemand {
  /** Where the licence is given. */
  readonly country: string;
  readonly evidence: string;
}

export interface PostingStatements {
  readonly visa: Statement;
  readonly relocation: Statement;
  readonly workRight?: WorkRight;
  readonly licence?: LicenceDemand;
}

export function readStatements(description: string): PostingStatements {
  const sentences = sentencesOf(description);
  const citizen = sentences.find((sentence) => CITIZENSHIP.test(sentence));
  const authorised = citizen ?? sentences.find((sentence) => AUTHORISED.test(sentence) && !/\bno\b/i.test(sentence));
  const licensed = sentences.find((sentence) => US_LICENCE.test(sentence));
  return {
    visa: read(sentences, VISA_TOPIC),
    relocation: read(sentences, RELOCATION_TOPIC),
    ...(authorised
      ? {
          workRight: { place: parsePlace(authorised), citizenship: citizen !== undefined, evidence: quote(authorised) },
        }
      : {}),
    ...(licensed ? { licence: { country: 'US', evidence: quote(licensed) } } : {}),
  };
}
