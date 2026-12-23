/** Kind of contract, read from the board's job type, the title and clear statements in the text. */
export const EMPLOYMENT_TYPES = ['full-time', 'part-time', 'permanent', 'contract', 'temporary', 'internship'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

const PATTERNS: ReadonlyArray<[EmploymentType, RegExp]> = [
  ['full-time', /\b(?:full[-_ ]?time|vollzeit|heltid)\b/i],
  ['part-time', /\b(?:part[-_ ]?time|teilzeit|deltid)\b/i],
  ['permanent', /\b(?:permanent|unlimited contract|unbefristet\w*|tillsvidare\w*)\b/i],
  ['contract', /\b(?:contract(?:or)?|freelance\w*|b2b contract|per diem)\b/i],
  ['temporary', /\b(?:temporary|fixed[- ]term|befristet\w*|seasonal)\b/i],
  ['internship', /\b(?:intern|internship|trainee|praktik\w*|werkstudent\w*|apprentice\w*)\b/i],
];
/** In running text the words also mean other things ("contract testing"), so there they need a noun next to them. */
const IN_TEXT =
  /\b(?:full[- ]time|part[- ]time|permanent|fixed[- ]term|temporary|freelance)\s+(?:role|position|job|contract|employment|employee|opportunity)\b/gi;

export function employmentTypes(jobType: string | undefined, title: string, description: string): EmploymentType[] {
  const statements = (description.match(IN_TEXT) ?? []).map((words) => words.replace(/\s+contract$/i, ''));
  const text = [jobType ?? '', title.replace(/contract test\w*/gi, ''), ...statements].join(' | ');
  return PATTERNS.filter(([, regex]) => regex.test(text)).map(([type]) => type);
}
