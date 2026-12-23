/**
 * Finds dictionary terms (skills, job titles, languages) in free text.
 *
 * Why a custom matcher instead of `text.includes(term)`:
 * - Word boundaries that understand tech names: "Java" must not match "JavaScript", "C++" and "C#" contain
 *   characters that `\b` does not treat as word characters, "Node.js" ends in a dot-word.
 * - Some aliases are also ordinary words ("Express", "Spring", "Swift", "Lean") or short acronyms ("QA", "PR").
 *   Those are matched case-sensitively, exactly as written in the dictionary, so "in spring 2027" or "a lean team"
 *   do not count as skills.
 * - Speed: a CV is matched once, but a search ranks several hundred postings of a few kilobytes each. All aliases
 *   are compiled into two alternations (one case-insensitive, one case-sensitive), longest first, so each text is
 *   scanned twice instead of once per alias.
 */

/** Aliases that are ordinary English words when written in lower case. */
const ORDINARY_WORDS = new Set([
  'Express', 'Spring', 'Swift', 'Node', 'Rust', 'Unity', 'Lean', 'Rails', 'Vue', 'Ruby', 'Scala', 'Dart', 'Helm',
  'Spark', 'Pact', 'Xray', 'Zephyr', 'Sketch', 'Blender', 'Illustrator', 'Looker', 'Jest', 'Mocha', 'Chai', 'Apex',
  'Waterfall', 'Asana', 'Epic', 'Excel', 'Shell', 'Flask', 'Django', 'Angular', 'Svelte', 'Kotlin', 'Elixir', 'Git',
  'Spring Framework', 'Express.js', 'Solar', 'Grafana', 'Datadog', 'Cypress', 'Playwright', 'Gatling', 'Postman',
  'Cucumber', 'Jenkins', 'Ansible', 'Terraform', 'Kafka', 'Redis', 'Snowflake', 'Hadoop', 'Airflow', 'Databricks',
  'Tableau', 'Workday', 'Personio', 'Xero', 'Pipedrive', 'Intercom', 'Trello', 'Kanban', 'Scrum', 'Agile', 'Figma',
  'Revit', 'Moodle', 'Cerner', 'Selenium', 'Appium', 'Jira', 'Confluence', 'Docker', 'Kubernetes', 'Linux', 'Unix',
  'REST Assured', 'Translation', 'Maintenance', 'Onboarding', 'Compliance', 'Logistics', 'Payroll', 'Audit',
]);

/** Case-sensitive when the alias is an ordinary word or a short acronym (up to 4 capitals, digits or symbols). */
export function isCaseSensitive(alias: string): boolean {
  return ORDINARY_WORDS.has(alias) || /^[A-Z0-9&/+#.-]{1,4}$/.test(alias);
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Text normalisation shared by CVs and postings: typographic quotes and dashes to ASCII, no-break and zero-width
 * spaces to a plain space, runs of whitespace to one space.
 */
export function normalizeText(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00A0\u2007\u202F\u200B\uFEFF]/g, ' ')
    .replace(/[ \t]+/g, ' ');
}

export interface TermHit {
  /** Canonical name of the term (the dictionary entry's display name). */
  readonly name: string;
  /** How often any of its aliases occurred. */
  readonly count: number;
}

export interface Term {
  readonly name: string;
  readonly aliases?: readonly string[];
}

/** Compiled matcher for one dictionary. Build it once and reuse it: compiling is the expensive part. */
export class TermMatcher {
  private readonly canonical = new Map<string, string>();
  private readonly insensitive: RegExp | null;
  private readonly sensitive: RegExp | null;

  constructor(terms: readonly Term[]) {
    const lower: string[] = [];
    const exact: string[] = [];
    for (const term of terms) {
      for (const alias of [term.name, ...(term.aliases ?? [])]) {
        if (isCaseSensitive(alias)) {
          this.canonical.set(alias, term.name);
          exact.push(alias);
        } else {
          this.canonical.set(alias.toLowerCase(), term.name);
          lower.push(alias);
        }
      }
    }
    this.insensitive = TermMatcher.compile(lower, 'giu');
    this.sensitive = TermMatcher.compile(exact, 'gu');
  }

  /** Every dictionary term found in `text`, with its count, in order of first appearance. */
  find(text: string): TermHit[] {
    const counts = new Map<string, number>();
    for (const hit of this.occurrences(text)) counts.set(hit.name, (counts.get(hit.name) ?? 0) + 1);
    return [...counts].map(([name, count]) => ({ name, count }));
  }

  /** How the text itself words each term it has: "Salesforce" for CRM. Every wording once, in order. */
  wordings(text: string): Map<string, string[]> {
    const found = new Map<string, string[]>();
    const hits = this.occurrences(text);
    // The two alternations are searched separately, so "Looker" is also found inside "Looker Studio".
    const inside = (a: { index: number; alias: string }, b: { index: number; alias: string }) =>
      a.alias.length < b.alias.length && a.index >= b.index && a.index + a.alias.length <= b.index + b.alias.length;
    for (const hit of hits) {
      const { name, alias } = hit;
      if (hits.some((other) => other.name === name && inside(hit, other))) continue;
      const list = found.get(name) ?? [];
      if (!list.some((known) => known.toLowerCase() === alias.toLowerCase())) found.set(name, [...list, alias]);
    }
    return found;
  }

  /** Every occurrence with its position in the normalised text, in order. */
  occurrences(text: string): { index: number; name: string; alias: string }[] {
    const normalized = normalizeText(text);
    const hits: { index: number; name: string; alias: string }[] = [];
    for (const [regex, key] of [
      [this.insensitive, (m: string) => m.toLowerCase()],
      [this.sensitive, (m: string) => m],
    ] as const) {
      if (!regex) continue;
      regex.lastIndex = 0;
      for (const match of normalized.matchAll(regex)) {
        const alias = match[1] ?? '';
        const name = this.canonical.get(key(alias));
        if (name) hits.push({ index: match.index ?? 0, name, alias });
      }
    }
    return hits.sort((a, b) => a.index - b.index);
  }

  /** Canonical name for one alias typed by the user, or undefined when the dictionary does not know it. */
  canonicalName(alias: string): string | undefined {
    const trimmed = alias.trim();
    return this.canonical.get(trimmed) ?? this.canonical.get(trimmed.toLowerCase());
  }

  private static compile(aliases: string[], flags: string): RegExp | null {
    if (aliases.length === 0) return null;
    const unique = [...new Set(aliases)].sort((a, b) => b.length - a.length);
    // A term starts after something that is not a letter, digit, '+', '#' or a word-joining '.', and ends before
    // something that is not a letter, digit, '+' or '#'. A trailing '.' (end of sentence) is fine.
    const body = unique.map(escape).join('|');
    return new RegExp(`(?<![\\p{L}\\p{N}+#]|[\\p{L}\\p{N}]\\.)(${body})(?![\\p{L}\\p{N}+#]|\\.[\\p{L}\\p{N}])`, flags);
  }
}
