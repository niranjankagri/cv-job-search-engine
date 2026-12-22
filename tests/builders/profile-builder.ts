/**
 * Test data builder for profiles: a sensible default person, and one method per thing a test wants to change.
 *   aProfile().withSkills('Java', 'SQL').livingIn('DE', 'Berlin').build()
 */
import type { LanguageLevel } from '../../src/knowledge/languages';
import type { Level } from '../../src/knowledge/titles';
import type { Profile, ProfileLanguage, ProfileSkill, WorkPreference } from '../../src/model/types';

export class ProfileBuilder {
  private profile: Profile = {
    headline: 'QA Engineer',
    titles: ['QA Engineer'],
    skills: [],
    yearsOfExperience: 5,
    level: 'mid',
    languages: [],
    countryCode: 'IN',
    preference: { remote: true, onsite: true, relocate: false },
    excludeWords: [],
  };

  withTitles(...titles: string[]): this {
    this.profile = { ...this.profile, titles, headline: titles[0] ?? '' };
    return this;
  }

  /** Core skills. */
  withSkills(...names: string[]): this {
    const skills: ProfileSkill[] = names.map((name) => ({ name, core: true, source: 'dictionary' }));
    this.profile = { ...this.profile, skills: [...this.profile.skills, ...skills] };
    return this;
  }

  withOtherSkills(...names: string[]): this {
    const skills: ProfileSkill[] = names.map((name) => ({ name, core: false, source: 'dictionary' }));
    this.profile = { ...this.profile, skills: [...this.profile.skills, ...skills] };
    return this;
  }

  /** Skills the dictionary does not know (from the CV's own skills section). */
  withCustomSkills(...names: string[]): this {
    const skills: ProfileSkill[] = names.map((name) => ({ name, core: true, source: 'cv-skills-section' }));
    this.profile = { ...this.profile, skills: [...this.profile.skills, ...skills] };
    return this;
  }

  withExperience(years: number, level: Level): this {
    this.profile = { ...this.profile, yearsOfExperience: years, level };
    return this;
  }

  speaking(name: string, level?: LanguageLevel): this {
    const language: ProfileLanguage = level ? { name, level } : { name };
    this.profile = { ...this.profile, languages: [...this.profile.languages, language] };
    return this;
  }

  livingIn(countryCode: string | undefined, city?: string): this {
    const { countryCode: _c, city: _city, ...rest } = this.profile;
    this.profile = { ...rest, ...(countryCode ? { countryCode } : {}), ...(city ? { city } : {}) };
    return this;
  }

  preferring(preference: Partial<WorkPreference>): this {
    this.profile = { ...this.profile, preference: { ...this.profile.preference, ...preference } };
    return this;
  }

  excluding(...words: string[]): this {
    this.profile = { ...this.profile, excludeWords: words };
    return this;
  }

  build(): Profile {
    return this.profile;
  }
}

export const aProfile = (): ProfileBuilder => new ProfileBuilder();
