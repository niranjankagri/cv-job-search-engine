/**
 * Compiled matchers for the dictionaries. Built on first use and then shared: compiling the skill alternation is
 * the expensive step, matching is cheap.
 */
import { LANGUAGES } from './languages';
import { CITIES, COUNTRIES } from './places';
import { SKILLS, type Field } from './skills';
import { TermMatcher } from './term-matcher';
import { TITLES } from './titles';

let skills: TermMatcher | undefined;
let titles: TermMatcher | undefined;
let languages: TermMatcher | undefined;
let countries: TermMatcher | undefined;
let cities: TermMatcher | undefined;

export const skillMatcher = (): TermMatcher => (skills ??= new TermMatcher(SKILLS));
export const titleMatcher = (): TermMatcher => (titles ??= new TermMatcher(TITLES.map((name) => ({ name }))));
export const languageMatcher = (): TermMatcher => (languages ??= new TermMatcher(LANGUAGES));
/** Country names and aliases; the hit's name is the country's name (see countryCodeOf). */
export const countryMatcher = (): TermMatcher => (countries ??= new TermMatcher(COUNTRIES));

const codeOf = new Map(COUNTRIES.map((country) => [country.name, country.code]));

/** ISO code of a country hit (the hit's name is the country's English name). */
export function countryCodeOf(name: string): string | undefined {
  return codeOf.get(name);
}
/** City names; the hit's name is "City|CC". */
export const cityMatcher = (): TermMatcher =>
  (cities ??= new TermMatcher(
    Object.entries(CITIES).map(([city, code]) => ({ name: `${city}|${code}`, aliases: [city] })),
  ));

const fieldOf = new Map(SKILLS.map((skill) => [skill.name, skill.field]));

/** Field of a dictionary skill, or undefined for a skill the dictionary does not know (from the CV or the user). */
export function skillField(name: string): Field | undefined {
  return fieldOf.get(name);
}

/** Tools and ways of working that half of all professions name: sharing them says little about the profession. */
const GENERIC = new Set(
  ['Jira', 'Confluence', 'Agile', 'Scrum', 'Kanban', 'Git', 'Project management', 'Stakeholder management'].map(
    (name) => name.toLowerCase(),
  ),
);
export const isGenericSkill = (name: string): boolean =>
  GENERIC.has(name.toLowerCase()) || ['soft-skills', 'office'].includes(fieldOf.get(name) ?? '');

export const isSoftSkill = (name: string): boolean => fieldOf.get(name) === 'soft-skills';
