/**
 * Splits CV text into its sections ("Experience", "Skills", ...).
 *
 * CVs have no fixed format, but almost all of them use short heading lines with a few well-known words. A line is a
 * heading when it is short, contains one of those words, and is not a sentence (no full stop, few words). Text
 * before the first heading is the header: name, headline and contact details.
 */
import { languageMatcher } from '../knowledge';

export type SectionKind =
  'header' | 'summary' | 'experience' | 'education' | 'skills' | 'languages' | 'certifications' | 'projects' | 'other';

const HEADINGS: ReadonlyArray<[SectionKind, RegExp]> = [
  [
    'summary',
    /^(professional |career )?(summary|profile|about( me)?|objective|personal statement|overview|introduction|kurzprofil|profil)$/,
  ],
  [
    'experience',
    /^(professional |work |relevant |employment |career )?(experience|history|employment|work history|employment history|career history|positions held|berufserfahrung|experiencia|expérience)$/,
  ],
  [
    'education',
    /^(education|academic background|qualifications|education and training|education & training|ausbildung|studium|formación|formation)$/,
  ],
  [
    'skills',
    /^((key|core|technical|professional|hard|soft|it|computer)\s+)?(skills|competencies|competences|expertise|skill set|skills & tools|skills and tools|tools|technologies|tech stack|kenntnisse|fähigkeiten|habilidades|compétences)( (&|and) (tools|technologies|competencies))?$/,
  ],
  ['languages', /^(languages?|language skills|sprachen|sprachkenntnisse|idiomas|langues)$/],
  [
    'certifications',
    /^(certifications?|certificates|licen[cs]es?( (&|and) certifications)?|courses|training|zertifikate)$/,
  ],
  ['projects', /^((personal|selected|key) )?projects$/],
  [
    'other',
    /^(interests|hobbies|references|volunteer(ing)?( experience)?|awards|publications|achievements|additional information)$/,
  ],
];

export interface Section {
  readonly kind: SectionKind;
  readonly heading: string;
  readonly lines: readonly string[];
}

/** Heading kind for one line, or undefined when the line is ordinary text. */
export function headingKind(line: string): SectionKind | undefined {
  const text = line
    .trim()
    .replace(/^[#=*\-•\s]+|[:#=*\-\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (text.length === 0 || text.length > 45 || text.split(' ').length > 5) return undefined;
  return HEADINGS.find(([, regex]) => regex.test(text))?.[0];
}

/** Sections in document order. The first one is always the header (possibly empty). */
export function splitSections(text: string): Section[] {
  const sections: Section[] = [];
  let current: { kind: SectionKind; heading: string; lines: string[] } = { kind: 'header', heading: '', lines: [] };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const kind = headingKind(line);
    // "Skills: Java, Python, SQL" is a heading and its first content line in one.
    const inline = kind ? undefined : /^([^:]{2,40}):\s*(\S.*)$/.exec(line);
    const named = inline?.[1] ? headingKind(inline[1]) : undefined;
    // "Languages: Java, Python" inside the skills section is a group of skills, not the spoken languages.
    const isSkillGroup =
      current.kind === 'skills' && named === 'languages' && languageMatcher().find(inline?.[2] ?? '').length === 0;
    const inlineKind = isSkillGroup ? undefined : named;
    if (kind) {
      sections.push(current);
      current = { kind, heading: line, lines: [] };
    } else if (inlineKind && inline?.[1] && inline[2]) {
      sections.push(current);
      current = { kind: inlineKind, heading: inline[1], lines: [inline[2]] };
    } else if (line.length > 0) {
      current.lines.push(line);
    }
  }
  sections.push(current);
  return sections;
}

/** All lines of the sections of one kind, in order. */
export function linesOf(sections: readonly Section[], kind: SectionKind): string[] {
  return sections.filter((section) => section.kind === kind).flatMap((section) => section.lines);
}
