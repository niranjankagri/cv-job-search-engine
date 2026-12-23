/**
 * Step 2: the profile the engine read from the CV, every part editable. Nothing here is final: the user corrects
 * what the parser got wrong, adds what the CV left out, and sets where and how they want to work.
 */
import type { Controller } from '../../app/controller';
import { SOURCE_INFO } from '../../jobs/source-factory';
import { languageMatcher, skillMatcher } from '../../knowledge';
import { CEFR, levelIn, type LanguageLevel } from '../../knowledge/languages';
import { COUNTRIES } from '../../knowledge/places';
import { LEVELS, type Level } from '../../knowledge/titles';
import type { Profile, ProfileLanguage, ProfileSkill, SourceId } from '../../model/types';
import { h } from '../dom';
import { chipList } from './chip-list';

const LEVEL_LABELS: Readonly<Record<Level, string>> = {
  intern: 'Intern / trainee',
  junior: 'Junior (0-2 years)',
  mid: 'Mid-level (3-5 years)',
  senior: 'Senior (6+ years)',
  lead: 'Lead / principal',
  executive: 'Head / director',
};

const languageText = (l: ProfileLanguage) => (l.level ? `${l.name} ${l.level}` : l.name);

function parseLanguage(text: string): ProfileLanguage | undefined {
  const name = languageMatcher().find(text)[0]?.name ?? text.replace(/\b([ABC][12]|native)\b/gi, '').trim();
  if (!name) return undefined;
  const level: LanguageLevel | undefined = levelIn(text);
  return level ? { name, level } : { name };
}

export function profileStep(controller: Controller): HTMLElement {
  const state = controller.store.get();
  const profile = state.profile;
  if (!profile) return h('section', { class: 'step' });
  const update = (change: Partial<Profile>) => controller.updateProfile({ ...profile, ...change });
  const checkbox = (id: string, label: string, checked: boolean, onChange: (value: boolean) => void) =>
    h(
      'label',
      { class: 'check', for: id },
      h('input', {
        id,
        type: 'checkbox',
        checked,
        onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked),
      }),
      label,
    );

  const coreCount = profile.skills.filter((s) => s.core).length;

  return h(
    'section',
    { class: 'step', 'aria-labelledby': 'profile-heading', 'data-testid': 'profile-step' },
    h('h2', { id: 'profile-heading' }, '2. Your profile'),
    h(
      'p',
      { class: 'lead' },
      profile.name ? `Read from ${profile.name}'s CV. ` : 'Read from your CV. ',
      'Check it: the search and every score use only what is here.',
    ),

    h(
      'div',
      { class: 'grid' },
      h(
        'div',
        { class: 'field' },
        h('label', { for: 'headline' }, 'Headline'),
        h('input', {
          id: 'headline',
          type: 'text',
          value: profile.headline,
          onchange: (e: Event) => update({ headline: (e.target as HTMLInputElement).value }),
        }),
      ),
      h(
        'div',
        { class: 'field-row' },
        h(
          'div',
          { class: 'field' },
          h('label', { for: 'years' }, 'Years of experience'),
          h('input', {
            id: 'years',
            type: 'number',
            min: 0,
            max: 50,
            step: 0.5,
            value: String(profile.yearsOfExperience),
            onchange: (e: Event) =>
              update({ yearsOfExperience: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) }),
          }),
        ),
        h(
          'div',
          { class: 'field' },
          h('label', { for: 'level' }, 'Level'),
          h(
            'select',
            { id: 'level', onchange: (e: Event) => update({ level: (e.target as HTMLSelectElement).value as Level }) },
            LEVELS.map((level) =>
              h('option', { value: level, selected: level === profile.level }, LEVEL_LABELS[level]),
            ),
          ),
        ),
      ),
    ),

    chipList<string>({
      id: 'titles',
      label: 'Roles you are looking for',
      hint: 'Most important first. Postings are compared with these titles.',
      items: profile.titles,
      text: (t) => t,
      parse: (t) => t,
      onChange: (titles) => update({ titles }),
      placeholder: 'e.g. Data Analyst',
    }),

    chipList<ProfileSkill>({
      id: 'skills',
      label: `Skills (${profile.skills.length}, ${coreCount} core)`,
      hint: 'Core skills (filled) count more. Click a skill to switch it between core and other.',
      items: profile.skills,
      text: (s) => s.name,
      chipClass: (s) => (s.core ? 'core' : undefined),
      onToggle: (s) => update({ skills: profile.skills.map((x) => (x === s ? { ...x, core: !x.core } : x)) }),
      toggleTitle: 'Switch between core and other skill',
      parse: (t) => ({ name: skillMatcher().canonicalName(t) ?? t, core: true, source: 'user' }),
      onChange: (skills) => update({ skills }),
      placeholder: 'e.g. Excel, Forklift licence',
    }),

    chipList<ProfileLanguage>({
      id: 'languages',
      label: 'Languages',
      hint: 'Add a level to be precise ("German B1"). Postings that need B2+ in a language you lack are marked.',
      items: profile.languages,
      text: languageText,
      parse: parseLanguage,
      onChange: (languages) => update({ languages }),
      placeholder: `e.g. Spanish ${CEFR[3]}`,
    }),

    h(
      'fieldset',
      { class: 'where' },
      h('legend', {}, 'Where you want to work'),
      h(
        'div',
        { class: 'field-row' },
        h(
          'div',
          { class: 'field' },
          h('label', { for: 'city' }, 'City'),
          h('input', {
            id: 'city',
            type: 'text',
            value: profile.city ?? '',
            onchange: (e: Event) => {
              const city = (e.target as HTMLInputElement).value.trim();
              const { city: _old, ...rest } = profile;
              controller.updateProfile(city ? { ...rest, city } : rest);
            },
          }),
        ),
        h(
          'div',
          { class: 'field' },
          h('label', { for: 'country' }, 'Country'),
          h(
            'select',
            {
              id: 'country',
              onchange: (e: Event) => {
                const code = (e.target as HTMLSelectElement).value;
                const { countryCode: _old, ...rest } = profile;
                controller.updateProfile(code ? { ...rest, countryCode: code } : rest);
              },
            },
            h('option', { value: '', selected: !profile.countryCode }, 'Not set'),
            [...COUNTRIES]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => h('option', { value: c.code, selected: c.code === profile.countryCode }, c.name)),
          ),
        ),
      ),
      h(
        'div',
        { class: 'checks' },
        checkbox('pref-remote', 'Remote', profile.preference.remote, (remote) =>
          update({ preference: { ...profile.preference, remote } }),
        ),
        checkbox('pref-onsite', 'On-site or hybrid in my country', profile.preference.onsite, (onsite) =>
          update({ preference: { ...profile.preference, onsite } }),
        ),
        checkbox('pref-relocate', 'Open to relocating abroad', profile.preference.relocate, (relocate) =>
          update({ preference: { ...profile.preference, relocate } }),
        ),
      ),
    ),

    chipList<string>({
      id: 'exclude',
      label: 'Never show jobs that mention',
      items: profile.excludeWords,
      text: (t) => t,
      parse: (t) => t,
      onChange: (excludeWords) => update({ excludeWords }),
      placeholder: 'e.g. unpaid, night shift',
    }),

    h(
      'fieldset',
      { class: 'boards' },
      h('legend', {}, 'Job boards to search'),
      SOURCE_INFO.map((info) =>
        checkbox(`source-${info.id}`, `${info.name}: ${info.description}`, state.sources.includes(info.id), (on) => {
          const sources: SourceId[] = on ? [...state.sources, info.id] : state.sources.filter((id) => id !== info.id);
          controller.setSources(sources);
        }),
      ),
    ),

    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        { type: 'button', class: 'primary', 'data-testid': 'find-jobs', onclick: () => void controller.findJobs() },
        'Find jobs',
      ),
      h(
        'button',
        { type: 'button', class: 'secondary', onclick: () => controller.goTo('resume') },
        'Create a resume for a job',
      ),
      h('button', { type: 'button', class: 'secondary', onclick: () => controller.goTo('cv') }, 'Use another CV'),
    ),
  );
}
