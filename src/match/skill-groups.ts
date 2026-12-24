/**
 * Which skills of a sentence are alternatives: "Java or Ruby", "at least two of Java, Python and JavaScript", "CI tools
 * such as Jenkins, GitHub Actions", "REST Assured or an equivalent framework".
 *
 * Skills that follow each other with nothing but commas and joining words between them form a run. In a run a comma
 * means what the next "and" or "or" means, "and" separates requirements, and "or" joins alternatives, so "Java and
 * either Selenium or Playwright" is Java plus one of two. Words in front of a run ("one of", "at least two of") decide
 * for the whole run.
 */

export interface SkillHit {
  readonly index: number;
  readonly name: string;
  readonly alias: string;
}

export interface Alternatives<H extends SkillHit = SkillHit> {
  readonly hits: readonly H[];
  readonly needed: number;
  /** "or equivalent", "or similar". */
  readonly open: boolean;
}

type Joint = 'and' | 'or' | 'comma';

const SMALL = String.raw`(?:either|both|with|in|using|the|an?|of|on|experience|knowledge|strong|good|solid|hands-on|also|even)`;
const BETWEEN = new RegExp(
  String.raw`^[\s,()"']*(?:(and\s*\/\s*or|\/|or|oder|eller|and|und|och|&|\+|as well as|plus)(?![a-z]))?(?:[\s,(]*${SMALL}(?![a-z]))*[\s("']*$`,
  'i',
);
const NUMBER: Readonly<Record<string, number>> = { one: 1, '1': 1, two: 2, '2': 2, three: 3, '3': 3 };
/** In front of a run. The gap allows "one of the following languages:". */
const SOME_OF =
  /\b(?:(?:at least|minimum(?: of)?|any)\s+)?(one|two|three|[123])\s+(?:or more\s+)?(?:of|from)\b[^.;,]{0,45}$/i;
const ANY_OF =
  /\b(?:any(?: of)?|either|mindestens eine?[rs]?)\b(?:\s+(?:the|these|following|of|der|folgenden))*[\s:]*$/i;
const EXAMPLES = /(?:\bsuch as|\be\.\s?g\.?,?|\bfor example,?|\bfor instance,?|\bz\.\s?b\.)\s*:?\s*$/i;
const OR_SIMILAR =
  /^[\s,)]*\(?\s*(?:or|oder|and\/or)\s+(?:(?:an?|any|some|other|another|eine?|ein)\s+)*(?:equivalent|similar|comparable|alternative|alternatives|related|other|another|vergleichbar|ähnlich)/i;
/** In the sentence after the skills. */
export const ONE_IS_ENOUGH =
  /\b(?:either|any|one|eine?[rs]?)\b(?:\s+\w+){0,3}\s+(?:is|are|will be|would be|ist)\s+(?:sufficient|enough|fine|ok|okay|acceptable|ausreichend)\b/i;

function jointOf(text: string): Joint | undefined {
  const match = BETWEEN.exec(text);
  if (!match) return undefined;
  const word = match[1]?.toLowerCase().replace(/\s/g, '');
  if (!word) return text.includes(',') ? 'comma' : undefined;
  return ['or', 'oder', 'eller', '/', 'and/or'].includes(word) ? 'or' : 'and';
}

/** The alternatives among the skills of one sentence. `enough`: the next sentence says that one of them will do. */
export function groupsIn<H extends SkillHit>(
  sentence: { readonly start: number; readonly text: string },
  hits: readonly H[],
  enough = false,
): Alternatives<H>[] {
  const at = (hit: H): number => hit.index - sentence.start;
  const endOf = (hit: H): number => at(hit) + hit.alias.length;
  const runs: { hits: H[]; joints: Joint[] }[] = [];
  let last: H | undefined;
  for (const hit of hits) {
    const run = runs.at(-1);
    const joint = last && jointOf(sentence.text.slice(endOf(last), at(hit)));
    if (run && joint) {
      run.joints.push(joint);
      run.hits.push(hit);
    } else runs.push({ hits: [hit], joints: [] });
    last = hit;
  }

  return runs.flatMap((run, i): Alternatives<H>[] => {
    const [first] = run.hits;
    const end = run.hits.at(-1);
    if (!first || !end) return [];
    const before = sentence.text.slice(0, at(first));
    const open = OR_SIMILAR.test(sentence.text.slice(endOf(end)));
    const several = run.hits.length > 1;
    const some = SOME_OF.exec(before);
    if (several && some) return [{ hits: run.hits, needed: NUMBER[some[1]?.toLowerCase() ?? ''] ?? 1, open }];
    if (several && (EXAMPLES.test(before) || (enough && i === runs.length - 1)))
      return [{ hits: run.hits, needed: 1, open: open || EXAMPLES.test(before) }];

    // Commas take the meaning of the next joining word; after the last one they mean "and".
    const joints = [...run.joints];
    let meaning: Joint = ANY_OF.test(before) || open ? 'or' : 'and';
    for (let j = joints.length - 1; j >= 0; j--) {
      if (joints[j] === 'comma') joints[j] = meaning;
      else meaning = joints[j] ?? meaning;
    }
    const parts: H[][] = [[first]];
    run.hits.slice(1).forEach((hit, j) => {
      if (joints[j] === 'or') parts.at(-1)?.push(hit);
      else parts.push([hit]);
    });
    return parts.flatMap((part, p) => {
      const isOpen = open && p === parts.length - 1;
      const distinct = new Set(part.map((hit) => hit.name)).size;
      return distinct > 1 || isOpen ? [{ hits: part, needed: 1, open: isOpen }] : [];
    });
  });
}
