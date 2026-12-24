/**
 * CV + profile + job -> a resume for that job.
 *
 * The rule above all others: the resume never claims anything the person did not. Tailoring only selects a title
 * the person has, names their own matching skills in the summary, and changes the order of skills and bullets.
 * What the job asks for and the CV lacks is reported to the user (requirement.ts), never written in.
 */
import { isSoftSkill, titleMatcher } from '../knowledge';
import { headerLines, parseHeadline } from '../cv/profile-parser';
import { isAchievement } from '../cv/cv-details';
import { splitSections, type Section, type SectionKind } from '../cv/sections';
import { writtenLanguage } from '../match/job-features';
import type { Profile } from '../model/types';
import { experienceLines, plainLines } from '../cv/cv-lines';
import { customSkills, readRequirement, skillWordings, type JobTarget, type Requirement } from './requirement';
import type { Resume, ResumeLine, ResumeSection } from './resume';

export interface TailoredResume {
  readonly resume: Resume;
  readonly requirement: Requirement;
  /** What was changed for this job, in plain words, so the user can check it. */
  readonly changes: readonly string[];
}

/** Order of the sections in every resume; the ones the CV does not have are left out. */
const ORDER: ReadonlyArray<[SectionKind, string]> = [
  ['summary', 'Summary'],
  ['skills', 'Skills'],
  ['experience', 'Experience'],
  ['projects', 'Projects'],
  ['certifications', 'Certifications'],
  ['education', 'Education'],
  ['languages', 'Languages'],
];

const MAX_OTHER_SKILLS = 15;

const list = (items: readonly string[]): string => items.join(', ');

/** The CV's own heading ("Berufserfahrung" stays), without decoration and not in capitals. */
function headingOf(sections: readonly Section[], fallback: string): string {
  const own = sections[0]?.heading.replace(/^[#=*\-•\s]+|[:#=*\-\s]+$/g, '') ?? '';
  if (!own) return fallback;
  return own === own.toUpperCase() ? own.charAt(0) + own.slice(1).toLowerCase() : own;
}

/** One of the person's own titles, when the job's title names it and their headline does not. */
function chooseHeadline(profile: Profile, jobTitle: string): string {
  const wanted = jobTitle.toLowerCase();
  const names = new Set(
    titleMatcher()
      .find(jobTitle)
      .map((hit) => hit.name.toLowerCase()),
  );
  const current = profile.headline.toLowerCase();
  const fits = (title: string) => names.has(title) || wanted.includes(title);
  const headlineTitles = titleMatcher()
    .find(profile.headline)
    .map((hit) => hit.name.toLowerCase());
  if (headlineTitles.some(fits)) return profile.headline;
  const own = profile.titles.find((title) => fits(title.toLowerCase()) && !current.includes(title.toLowerCase()));
  return own ?? (profile.headline || (profile.titles[0] ?? ''));
}

/** Moves the bullets that name asked-for skills up, inside their own job only. Equal bullets keep their order. */
export function orderBullets(lines: readonly ResumeLine[], relevance: (text: string) => number): ResumeLine[] {
  const result: ResumeLine[] = [];
  let run: ResumeLine[] = [];
  const flush = () => {
    const scored = run.map((line) => ({ line, score: relevance(line.text) }));
    result.push(...scored.sort((a, b) => b.score - a.score).map(({ line }) => line));
    run = [];
  };
  for (const line of lines) {
    if (line.kind === 'bullet') run.push(line);
    else {
      flush();
      result.push(line);
    }
  }
  flush();
  return result;
}

/**
 * How the CV itself words each skill. The dictionary groups wordings (HubSpot is "Marketing automation"), but a
 * resume must say what the person wrote: every wording of their skills section, else the first one in the CV. When
 * the CV also uses the job's word, that one comes first.
 */
function cvWords(cvText: string, sections: readonly Section[], profile: Profile, requirement: Requirement) {
  const own = customSkills(profile);
  const anywhere = skillWordings(cvText, own);
  const inSection = skillWordings(
    sections
      .filter((s) => s.kind === 'skills')
      .flatMap((s) => s.lines)
      .join('\n'),
    own,
  );
  const label = new Map(requirement.skills.map((s) => [s.name.toLowerCase(), s.label.toLowerCase()]));
  return (name: string): string[] => {
    const all = anywhere.get(name) ?? [name];
    const jobWord = all.find((word) => word.toLowerCase() === label.get(name.toLowerCase()));
    const words = [...(jobWord ? [jobWord] : []), ...(inSection.get(name) ?? (jobWord ? [] : all.slice(0, 1)))];
    const unique = words.filter((word, i) => words.findIndex((w) => w.toLowerCase() === word.toLowerCase()) === i);
    return unique.map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  };
}

function skillLines(profile: Profile, matching: readonly string[], words: (name: string) => string[]): ResumeLine[] {
  const asked = new Set(matching.map((name) => name.toLowerCase()));
  const others = profile.skills
    .filter((s) => !asked.has(s.name.toLowerCase()) && (s.core || s.source === 'user') && !isSoftSkill(s.name))
    .slice(0, MAX_OTHER_SKILLS)
    .map((s) => s.name);
  return [matching, others]
    .filter((group) => group.length)
    .map((group) => ({ kind: 'text', text: list(group.flatMap(words)) }));
}

const contactLines = (sections: readonly Section[], profile: Profile): string[] =>
  headerLines(sections).filter((line) => line !== profile.name && parseHeadline(line) !== profile.headline);

/** The CV as a resume, nothing tailored: the master resume, and what a tailored one is compared with. */
export function originalResume(cvText: string, profile: Profile): Resume {
  const sections = splitSections(cvText);
  const linesOf = (kind: SectionKind, found: readonly Section[]) =>
    (kind === 'experience' ? experienceLines : plainLines)(found.flatMap((s) => s.lines));
  const make = (kind: SectionKind, found: readonly Section[], fallback: string): ResumeSection => ({
    kind,
    heading: headingOf(found, fallback),
    lines: linesOf(kind, found),
  });
  return {
    name: profile.name ?? '',
    headline: profile.headline,
    contact: contactLines(sections, profile),
    sections: [
      ...ORDER.map(([kind, fallback]) =>
        make(
          kind,
          sections.filter((s) => s.kind === kind),
          fallback,
        ),
      ),
      ...sections.filter((s) => s.kind === 'other').map((s) => make('other', [s], 'More')),
    ].filter((s) => s.lines.length > 0),
  };
}

/** For a CV without a summary: role, years and proven skills, all of them facts of the CV. */
function summaryFrom(
  profile: Profile,
  headline: string,
  matching: readonly string[],
  atWork: ReadonlyMap<string, unknown>,
  words: (name: string) => string[],
): string | undefined {
  const years = Math.floor(profile.yearsOfExperience);
  const proven = matching.filter((name) => atWork.has(name)).slice(0, 5);
  if (!headline || (years < 1 && proven.length === 0)) return undefined;
  const role = years >= 1 ? `${headline} with ${years} ${years === 1 ? 'year' : 'years'} of experience` : headline;
  const skills = proven.map((name) => words(name)[0] ?? name);
  const listed = skills.length > 1 ? `${skills.slice(0, -1).join(', ')} and ${skills.at(-1)}` : skills[0];
  return `${role}${listed ? `, having worked with ${listed}` : ''}.`;
}

export function tailorResume(cvText: string, profile: Profile, target: JobTarget): TailoredResume {
  const sections = splitSections(cvText);
  const requirement = readRequirement(target, profile);
  const asked = new Set(requirement.skills.map((s) => s.name));
  const has = new Set(profile.skills.map((s) => s.name.toLowerCase()));
  const isRequired = (name: string) => requirement.necessity[name] === 'mandatory';
  // What the job requires comes first, then its other skills; each in the order of the posting.
  const matching = requirement.skills
    .map((s) => s.name)
    .filter((name) => has.has(name.toLowerCase()))
    .sort((a, b) => Number(isRequired(b)) - Number(isRequired(a)));
  const words = cvWords(cvText, sections, profile, requirement);
  const own = customSkills(profile);
  /** Required skills count double; between equal bullets the one with a result in numbers goes first. */
  const relevance = (text: string) => {
    const named = [...skillWordings(text, own).keys()].filter((s) => asked.has(s));
    const points = named.reduce((sum, name) => sum + (isRequired(name) ? 2 : 1), 0);
    return points > 0 && isAchievement(text) ? points + 0.5 : points;
  };
  const atWork = skillWordings(
    sections
      .filter((s) => s.kind === 'experience' || s.kind === 'projects')
      .flatMap((s) => s.lines)
      .join('\n'),
    own,
  );
  const changes: string[] = [];

  const headline = chooseHeadline(profile, target.title);
  if (headline !== profile.headline && profile.headline) {
    changes.push(
      `Headline: "${headline}", one of your own titles, because the job's title names it (was "${profile.headline}")`,
    );
  }

  const build: Partial<Record<SectionKind, (own: readonly Section[]) => ResumeLine[]>> = {
    summary: (found) => {
      const lines = plainLines(found.flatMap((s) => s.lines));
      // Lines of a paragraph belong together, however the CV wrapped them.
      const text = lines.every((l) => l.kind === 'text') ? lines.map((l) => l.text).join(' ') : '';
      const summary: ResumeLine[] = text ? [{ kind: 'text', text }] : lines;
      // The added sentence is English, so a CV in another language goes without it.
      if (writtenLanguage(cvText)) return summary;
      if (summary.length === 0) {
        const written = summaryFrom(profile, headline, matching, atWork, words);
        if (written) changes.push('Summary: your CV has none, so one sentence was written from its facts');
        return written ? [{ kind: 'text', text: written }] : [];
      }
      const mentioned = skillWordings(lines.map((l) => l.text).join('\n'), own);
      const extra = matching
        .filter((s) => !mentioned.has(s))
        // A skill that a job of theirs shows is better proof than one from a list.
        .sort((a, b) => Number(atWork.has(b)) - Number(atWork.has(a)))
        .slice(0, 6)
        .map((s) => words(s)[0] ?? s);
      if (extra.length === 0) return summary;
      changes.push(`Summary: added your matching skills it did not name (${list(extra)})`);
      const sentence = `Relevant skills for this role: ${list(extra)}.`;
      return text ? [{ kind: 'text', text: `${text} ${sentence}` }] : [...summary, { kind: 'text', text: sentence }];
    },
    skills: () => {
      const lines = skillLines(profile, matching, words);
      if (matching.length)
        changes.push(`Skills: what the job asks for comes first (${matching.length} of your skills)`);
      return lines;
    },
    experience: (found) => experienceLines(found.flatMap((s) => s.lines)),
    languages: () =>
      profile.languages.length
        ? [{ kind: 'text', text: list(profile.languages.map((l) => (l.level ? `${l.name} (${l.level})` : l.name))) }]
        : [],
  };

  const make = (kind: SectionKind, found: readonly Section[], fallback: string): ResumeSection => {
    const lines = build[kind]?.(found) ?? plainLines(found.flatMap((s) => s.lines));
    if (kind !== 'experience' && kind !== 'projects') return { kind, heading: headingOf(found, fallback), lines };
    const ordered = orderBullets(lines, relevance);
    if (ordered.some((line, i) => line !== lines[i])) {
      changes.push(`${headingOf(found, fallback)}: the bullets closest to the job moved to the top of their entry`);
    }
    return { kind, heading: headingOf(found, fallback), lines: ordered };
  };

  const named = ORDER.map(([kind, fallback]) =>
    make(
      kind,
      sections.filter((s) => s.kind === kind),
      fallback,
    ),
  );
  // Everything else the CV has (awards, volunteering, ...) follows under its own heading.
  const other = sections.filter((s) => s.kind === 'other').map((s) => make('other', [s], 'More'));

  return {
    requirement,
    changes,
    resume: {
      name: profile.name ?? '',
      headline,
      contact: contactLines(sections, profile),
      sections: [...named, ...other].filter((s) => s.lines.length > 0),
    },
  };
}
