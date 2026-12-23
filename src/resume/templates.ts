/**
 * Looks for the same resume. A template is data only: colours, sizes and the order of the sections. The preview, the
 * Word file and the PDF read it, so all three agree, and every template stays one column of real text, which is what
 * applicant tracking systems read without mistakes.
 */
import type { SectionKind } from '../cv/sections';
import type { Resume } from './resume';

export interface Template {
  readonly name: string;
  readonly description: string;
  /** Hex colour of the name, the headings and their line. */
  readonly accent: string;
  readonly font: 'sans' | 'serif';
  /** Sizes in points. */
  readonly nameSize: number;
  readonly headingSize: number;
  readonly textSize: number;
  readonly capitals: boolean;
  readonly line: boolean;
  readonly centered: boolean;
  readonly order: readonly SectionKind[];
}

const USUAL: readonly SectionKind[] = [
  'summary',
  'skills',
  'experience',
  'projects',
  'certifications',
  'education',
  'languages',
  'other',
];
const base: Template = {
  name: '',
  description: '',
  accent: '234E70',
  font: 'sans',
  nameSize: 20,
  headingSize: 12.5,
  textSize: 10.5,
  capitals: false,
  line: true,
  centered: false,
  order: USUAL,
};

export const TEMPLATES = {
  modern: { ...base, name: 'Modern professional', description: 'Blue headings with a line, skills near the top' },
  ats: {
    ...base,
    name: 'ATS-friendly',
    description: 'Black and plain, nothing a parser could stumble on',
    accent: '000000',
    nameSize: 16,
    headingSize: 12,
    line: false,
    capitals: true,
  },
  technical: {
    ...base,
    name: 'Technical specialist',
    description: 'Skills and projects before the job history, compact',
    accent: '0F5C5C',
    nameSize: 18,
    textSize: 10,
    order: ['skills', 'summary', 'projects', 'experience', 'certifications', 'education', 'languages', 'other'],
  },
  leadership: {
    ...base,
    name: 'Senior leadership',
    description: 'Classic serif type, summary and experience first',
    accent: '3B2F2F',
    font: 'serif',
    nameSize: 22,
    headingSize: 13,
    textSize: 11,
    centered: true,
    order: ['summary', 'experience', 'skills', 'education', 'certifications', 'languages', 'projects', 'other'],
  },
  european: {
    ...base,
    name: 'European professional',
    description: 'Education and languages higher up, as many employers in Europe expect',
    accent: '1F3A93',
    order: ['summary', 'experience', 'education', 'languages', 'skills', 'certifications', 'projects', 'other'],
  },
} as const satisfies Readonly<Record<string, Template>>;
export type TemplateId = keyof typeof TEMPLATES;
export const DEFAULT_TEMPLATE: TemplateId = 'modern';

export const templateOf = (id: string | undefined): Template =>
  TEMPLATES[id as TemplateId] ?? TEMPLATES[DEFAULT_TEMPLATE];

/** The resume with its sections in the template's order; sections of one kind keep their own order. */
export function inTemplateOrder(resume: Resume, id: TemplateId): Resume {
  const order: readonly SectionKind[] = TEMPLATES[id].order;
  const rank = (kind: SectionKind) => (order.includes(kind) ? order.indexOf(kind) : order.length);
  return { ...resume, sections: [...resume.sections].sort((a, b) => rank(a.kind) - rank(b.kind)) };
}
