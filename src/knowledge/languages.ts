/**
 * Spoken languages and how CVs and postings state the level.
 *
 * Levels are kept as CEFR (A1 ... C2, plus "native"), the scale most CVs in Europe use; plain words ("fluent",
 * "basic", "mother tongue") are mapped onto it.
 */
export const LANGUAGES: readonly { name: string; aliases?: string[] }[] = [
  { name: 'English', aliases: ['Englisch', 'Anglais', 'Inglés', 'Ingles'] },
  { name: 'German', aliases: ['Deutsch', 'Allemand', 'Alemán', 'Aleman'] },
  { name: 'French', aliases: ['Français', 'Francais', 'Französisch', 'Francés'] },
  { name: 'Spanish', aliases: ['Español', 'Espanol', 'Castellano', 'Spanisch'] },
  { name: 'Italian', aliases: ['Italiano', 'Italienisch'] },
  { name: 'Portuguese', aliases: ['Português', 'Portugues'] },
  { name: 'Dutch', aliases: ['Nederlands', 'Flemish', 'Niederländisch'] },
  { name: 'Polish', aliases: ['Polski'] },
  { name: 'Czech' },
  { name: 'Slovak' },
  { name: 'Hungarian' },
  { name: 'Romanian' },
  { name: 'Bulgarian' },
  { name: 'Greek' },
  { name: 'Croatian' },
  { name: 'Serbian' },
  { name: 'Ukrainian' },
  { name: 'Russian' },
  { name: 'Turkish' },
  { name: 'Swedish', aliases: ['Svenska'] },
  { name: 'Danish', aliases: ['Dansk'] },
  { name: 'Norwegian', aliases: ['Norsk'] },
  { name: 'Finnish', aliases: ['Suomi'] },
  { name: 'Estonian' },
  { name: 'Latvian' },
  { name: 'Lithuanian' },
  { name: 'Arabic' },
  { name: 'Hebrew' },
  { name: 'Persian', aliases: ['Farsi'] },
  { name: 'Hindi' },
  { name: 'Urdu' },
  { name: 'Bengali', aliases: ['Bangla'] },
  { name: 'Punjabi' },
  { name: 'Marathi' },
  { name: 'Gujarati' },
  { name: 'Tamil' },
  { name: 'Telugu' },
  { name: 'Kannada' },
  { name: 'Malayalam' },
  { name: 'Mandarin', aliases: ['Chinese', 'Mandarin Chinese', 'Putonghua'] },
  { name: 'Cantonese' },
  { name: 'Japanese' },
  { name: 'Korean' },
  { name: 'Vietnamese' },
  { name: 'Thai' },
  { name: 'Indonesian', aliases: ['Bahasa Indonesia'] },
  { name: 'Malay', aliases: ['Bahasa Melayu'] },
  { name: 'Tagalog', aliases: ['Filipino'] },
  { name: 'Swahili' },
];

export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native'] as const;
export type LanguageLevel = (typeof CEFR)[number];

const WORD_LEVELS: ReadonlyArray<[RegExp, LanguageLevel]> = [
  [/\b(native|mother tongue|first language|muttersprache|bilingual)\b/i, 'native'],
  [/\b(fluent|proficient|full professional|verhandlungssicher|fließend|fliessend|advanced)\b/i, 'C1'],
  [/\b(professional working|business level|business fluent|upper[- ]intermediate|very good|sehr gut)\b/i, 'B2'],
  [/\b(intermediate|conversational|working knowledge|good|gut)\b/i, 'B1'],
  [/\b(elementary|limited working|pre[- ]intermediate)\b/i, 'A2'],
  [/\b(basic|beginner|grundkenntnisse|learning)\b/i, 'A1'],
];

/** Level stated in a short piece of text such as "German (B2)" or "Spanish - conversational". */
export function levelIn(text: string): LanguageLevel | undefined {
  const cefr = /\b([ABC][12])\b/.exec(text);
  if (cefr?.[1]) return cefr[1] as LanguageLevel;
  return WORD_LEVELS.find(([regex]) => regex.test(text))?.[1];
}

export function levelRank(level: LanguageLevel): number {
  return CEFR.indexOf(level);
}
