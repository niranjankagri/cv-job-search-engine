/**
 * CV text -> Profile.
 *
 * Every step is a plain rule, so the result can be explained and the user can correct it in the profile editor:
 * - name and headline: the first lines of the header that look like a name and like a job title;
 * - titles: dictionary titles in the headline, summary and experience section, in that order;
 * - skills: dictionary skills anywhere in the CV, plus every item of the CV's own skills section (so skills the
 *   dictionary does not know still count);
 * - years: the date ranges in the experience section (cv/experience-dates.ts);
 * - level: from the years, raised by a "lead"/"head of" title;
 * - languages: the languages section (or "German (B2)"-style mentions), with their level;
 * - location: a known city or country in the header.
 */
import { cityMatcher, countryCodeOf, countryMatcher, languageMatcher, skillMatcher, titleMatcher } from '../knowledge';
import { levelIn } from '../knowledge/languages';
import { levelOfTitle, LEVELS, type Level } from '../knowledge/titles';
import type { Profile, ProfileLanguage, ProfileSkill } from '../model/types';
import { readBackground, readEmployment, relevantYears, type Employment } from './cv-details';
import { yearsOfExperience } from './experience-dates';
import { linesOf, splitSections, type Section } from './sections';

export const DEFAULT_PREFERENCE = { remote: true, onsite: true, relocate: false } as const;

const CONTACT = /@|https?:\/\/|www\.|linkedin|github\.com|\+?\d[\d\s()/-]{6,}\d/i;

/** A line that is probably a person's name: 2-4 words, letters only, each starting with a capital. */
export function looksLikeName(line: string): boolean {
  const words = line.trim().split(/\s+/);
  if (words.length < 2 || words.length > 4) return false;
  return words.every((word) => /^\p{Lu}[\p{L}'’-]*\.?$/u.test(word)) && !titleMatcher().find(line).length;
}

/** A header line the way the profile stores its headline: "QA Lead · Pune" and "QA Lead | Pune" are the same. */
export const parseHeadline = (line: string): string => line.replace(/\s*[|•·]\s*/g, ' | ').trim();

export const headerLines = (sections: readonly Section[]): string[] => linesOf(sections, 'header');

function headerParts(header: readonly string[]): { name?: string; headline: string } {
  const lines = header.slice(0, 8).filter((line) => !CONTACT.test(line));
  const nameLine = lines.find(looksLikeName);
  const headline =
    lines.find((line) => line !== nameLine && titleMatcher().find(line).length > 0) ??
    lines.find((line) => line !== nameLine && line.length <= 80 && !/[.!?]$/.test(line)) ??
    '';
  return { ...(nameLine ? { name: nameLine } : {}), headline: parseHeadline(headline) };
}

function findTitles(headline: string, sections: readonly Section[]): string[] {
  const titles: string[] = [];
  const add = (title: string) => {
    if (!titles.some((t) => t.toLowerCase() === title.toLowerCase())) titles.push(title);
  };
  // The headline's own wording first ("QA Automation Engineer" says more than the dictionary's "Automation
  // Engineer"), without level words: the level is scored separately.
  const headlineRole = headline
    .split(/\s*[|,;•·–]\s*|\s+-\s+/)[0]
    ?.replace(/\b(senior|sr\.?|junior|jr\.?|lead|principal|mid[- ]level)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (headlineRole && headlineRole.split(' ').length <= 6 && titleMatcher().find(headlineRole).length > 0) {
    add(headlineRole);
  }
  const ordered = [headline, ...linesOf(sections, 'summary'), ...linesOf(sections, 'experience')];
  for (const line of ordered) for (const hit of titleMatcher().find(line)) add(hit.name);
  // A headline that names a role the dictionary does not know ("Agile Coach | Speaker") is still the best title.
  if (titles.length === 0 && headline) {
    const first = headline.split(/\s*[|,;•·–]\s*|\s+-\s+/)[0]?.trim();
    if (first && first.length <= 60) add(first);
  }
  return titles.slice(0, 8);
}

/** Items of the skills section: "Java, Python; SQL | Excel", bullet lines, "Testing: Selenium, Cypress". */
export function skillItems(lines: readonly string[]): string[] {
  const items: string[] = [];
  for (const line of lines) {
    const content = line.replace(/^[•\-*–·▪●◦]\s*/, '').replace(/^[^:]{2,30}:\s*/, '');
    for (const part of content.split(/\s*[,;|•·]\s*|\s+-\s+/)) {
      const item = part
        .replace(/\(.*?\)/g, '')
        .replace(/[.:]+$/, '')
        .trim();
      const words = item.split(/\s+/).length;
      if (item.length >= 2 && item.length <= 40 && words <= 4 && !/\d{4}/.test(item)) items.push(item);
    }
  }
  return items;
}

function findSkills(text: string, sections: readonly Section[], headline: string): ProfileSkill[] {
  const sectionLines = linesOf(sections, 'skills');
  const sectionText = sectionLines.join('\n');
  const prominent = [headline, ...linesOf(sections, 'summary')].join('\n');
  const inSection = new Set(
    skillMatcher()
      .find(sectionText)
      .map((hit) => hit.name),
  );
  const inProminent = new Set(
    skillMatcher()
      .find(prominent)
      .map((hit) => hit.name),
  );

  const skills = new Map<string, ProfileSkill>();
  for (const hit of skillMatcher().find(text)) {
    const core = hit.count >= 2 || inSection.has(hit.name) || inProminent.has(hit.name);
    skills.set(hit.name.toLowerCase(), { name: hit.name, core, source: 'dictionary' });
  }
  for (const item of skillItems(sectionLines)) {
    const known = skillMatcher().canonicalName(item);
    const name = known ?? item;
    if (!skills.has(name.toLowerCase())) {
      skills.set(name.toLowerCase(), { name, core: true, source: known ? 'dictionary' : 'cv-skills-section' });
    }
  }
  // Core skills first, then by first appearance.
  return [...skills.values()].sort((a, b) => Number(b.core) - Number(a.core));
}

function findLanguages(text: string, sections: readonly Section[]): ProfileLanguage[] {
  const section = linesOf(sections, 'languages');
  const found = new Map<string, ProfileLanguage>();
  // In the languages section every language counts; elsewhere only with a level next to it ("German (B2)").
  const candidates = section.length > 0 ? section : text.split(/\r?\n/);
  for (const line of candidates) {
    // One line may hold several: "English (C2), German (B1)". Split so each gets its own level.
    for (const part of line.split(/\s*[,;|•·]\s*/)) {
      for (const hit of languageMatcher().find(part)) {
        const level = levelIn(part);
        if (section.length === 0 && !level) continue;
        if (!found.has(hit.name)) found.set(hit.name, level ? { name: hit.name, level } : { name: hit.name });
      }
    }
  }
  return [...found.values()];
}

function findLocation(header: readonly string[], name?: string): { city?: string; countryCode?: string } {
  const lines = header.slice(0, 10).filter((line) => line !== name);
  for (const line of lines) {
    const city = cityMatcher().find(line)[0];
    const country = countryMatcher().find(line)[0];
    if (city) {
      const [cityName = '', code = ''] = city.name.split('|');
      return { city: cityName, countryCode: (country && countryCodeOf(country.name)) ?? code };
    }
    const code = country && countryCodeOf(country.name);
    if (code) return { countryCode: code };
  }
  return {};
}

/** Level from years of experience, raised (never lowered) by the level of the most relevant title. */
export function levelFrom(years: number, titles: readonly string[]): Level {
  const byYears: Level = years < 3 ? 'junior' : years < 6 ? 'mid' : 'senior';
  const byTitle = titles
    .slice(0, 2)
    .map(levelOfTitle)
    .find((level) => level !== undefined);
  if (byTitle && LEVELS.indexOf(byTitle) > LEVELS.indexOf(byYears)) return byTitle;
  return byYears;
}

/** Marks skills by the dated jobs that name them: the current one, or only earlier ones. */
function withCurrentUse(skills: readonly ProfileSkill[], employment: readonly Employment[]): ProfileSkill[] {
  const named = (current: boolean) => {
    const jobs = employment.filter((job) => job.from && job.current === current);
    const text = jobs.flatMap((job) => [job.heading, ...job.bullets]).join('\n');
    return new Set(
      skillMatcher()
        .find(text)
        .map((hit) => hit.name),
    );
  };
  const [now, before] = [named(true), named(false)];
  return skills.map((skill) =>
    now.has(skill.name) ? { ...skill, current: true } : before.has(skill.name) ? { ...skill, current: false } : skill,
  );
}

/** Builds the profile. `today` is a parameter so tests do not depend on the date they run. */
export function parseProfile(text: string, today: Date = new Date()): Profile {
  const sections = splitSections(text);
  const header = headerLines(sections);
  const { name, headline } = headerParts(header);
  const titles = findTitles(headline, sections);
  const experience = linesOf(sections, 'experience').join('\n');
  // No experience heading found: read dates from everything except education.
  const datesText =
    experience ||
    sections
      .filter((s) => s.kind !== 'education')
      .flatMap((s) => s.lines)
      .join('\n');
  const years = yearsOfExperience(datesText, today);
  const employment = readEmployment(sections, today);
  const relevant = relevantYears(employment, titles);
  const skills = withCurrentUse(findSkills(text, sections, headline), employment);
  const languages = findLanguages(text, sections);
  const location = findLocation(header, name);
  return {
    ...(name ? { name } : {}),
    headline,
    titles,
    skills,
    yearsOfExperience: years,
    ...(relevant !== undefined && relevant < years ? { relevantYears: relevant } : {}),
    level: levelFrom(years, titles),
    languages,
    ...location,
    ...readBackground([...linesOf(sections, 'summary'), experience].join('\n')),
    preference: { ...DEFAULT_PREFERENCE },
    excludeWords: [],
    confidence: {
      name: name ? 'high' : 'low',
      titles: titles.length === 0 ? 'low' : titleMatcher().find(headline).length > 0 ? 'high' : 'medium',
      skills: linesOf(sections, 'skills').length > 0 ? 'high' : skills.length >= 5 ? 'medium' : 'low',
      years: years === 0 ? 'low' : experience ? 'high' : 'medium',
      languages: languages.length === 0 ? 'low' : linesOf(sections, 'languages').length > 0 ? 'high' : 'medium',
      location: location.city ? 'high' : location.countryCode ? 'medium' : 'low',
    },
  };
}
