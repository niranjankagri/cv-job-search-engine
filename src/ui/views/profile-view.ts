/**
 * My Profile: what the engine read from the CV, every part editable. Nothing here is final: the user corrects what the
 * reader got wrong, adds what the CV left out, and sets where and how they want to work.
 */
import type { Controller } from '../../app/controller';
import type { AppState } from '../../app/store';
import { readDetails, type ConfidenceField } from '../../cv/cv-details';
import { companyKey, companyName, KNOWN_COMPANIES } from '../../jobs/company-catalog';
import { ACCESS_LABEL, SITE_ACCESS } from '../../jobs/source-access';
import { describeHealth, type SourceHealth } from '../../jobs/source-health';
import { isAvailable, SOURCE_INFO } from '../../jobs/source-factory';
import { cityMatcher, countryCodeOf, languageMatcher, skillMatcher } from '../../knowledge';
import { CEFR, levelIn, type LanguageLevel } from '../../knowledge/languages';
import { countryByCode } from '../../knowledge/places';
import { LEVELS, type Level } from '../../knowledge/titles';
import { EMPLOYMENT_TYPES } from '../../match/employment';
import { COMPANY_PLATFORMS } from '../../jobs/sources/company-boards';
import type { CompanyBoard, Profile, ProfileLanguage, ProfileSkill, WorkPreference } from '../../model/types';
import { chipList } from '../components/chip-list';
import { confirmDialog, promptDialog } from '../components/dialog';
import { countryOptions, CURRENCIES } from '../components/filter-panel';
import { button, checkbox, checkGroup, numberField, selectField, textField } from '../components/forms';
import { dateText, h, type Child } from '../dom';
import { changed, type ViewFactory } from '../view';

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

const FIELD_LABEL: Readonly<Record<ConfidenceField, string>> = {
  name: 'name',
  titles: 'roles',
  skills: 'skills',
  years: 'years of experience',
  languages: 'languages',
  location: 'place',
};

/** Tells the user where to look first. */
function confidenceNote({ confidence = {} }: Profile): Child {
  const by = (level: string) =>
    (Object.keys(FIELD_LABEL) as ConfidenceField[]).filter((f) => confidence[f] === level).map((f) => FIELD_LABEL[f]);
  const [low, medium, high] = [by('low'), by('medium'), by('high')];
  if (low.length + medium.length + high.length === 0) return null;
  const line = (label: string, css: string, fields: string[]) =>
    fields.length ? h('li', {}, h('span', { class: `badge ${css}` }, label), ` ${fields.join(', ')}`) : null;
  return h(
    'ul',
    { class: 'confidence', 'data-testid': 'confidence', 'aria-label': 'How sure the reader is' },
    line('Please check', 'unavailable', low),
    line('Probably right', 'conflicting', medium),
    line('Clear in the CV', 'available', high),
  );
}

/** Contact, jobs, education and results: read from the CV text each time, never stored with the profile. */
function cvDetails(controller: Controller, cvText: string, now: Date): HTMLElement {
  const { contact, employment, education, certifications, achievements } = readDetails(cvText, now);
  const list = (title: string, items: readonly string[]) =>
    items.length
      ? [
          h('h4', {}, title),
          h(
            'ul',
            {},
            items.map((item) => h('li', {}, item)),
          ),
        ]
      : [];
  const text = h('textarea', { id: 'cv-source', rows: 14 });
  text.value = cvText;
  return h(
    'details',
    { class: 'cv-details', 'data-testid': 'cv-details' },
    h('summary', {}, 'Contact, jobs and education in your CV'),
    h(
      'p',
      { class: 'hint' },
      'Used for resumes and letters only. Never sent to a job board and not part of the stored profile.',
    ),
    ...list(
      'Contact',
      [contact.email, contact.phone, ...contact.links].filter((c): c is string => !!c),
    ),
    ...list(
      'Jobs',
      employment.map((job) => `${job.heading}${job.from ? ` (${job.from} to ${job.current ? 'now' : job.to})` : ''}`),
    ),
    ...list('Education', education),
    ...list('Certificates', certifications),
    ...list('Results in numbers', achievements),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'cv-source' }, 'Something wrong or missing? Correct the text'),
      text,
    ),
    button('Read this text again', () =>
      confirmDialog(
        'Read the CV again?',
        'The profile is made anew from this text. Changes you made to the profile itself are lost.',
        'Read again',
        () => controller.readCv(text.value),
      ),
    ),
  );
}

function namedProfiles(controller: Controller, { profiles }: AppState): HTMLElement {
  return h(
    'section',
    { class: 'panel', 'aria-labelledby': 'profiles-heading', 'data-testid': 'profiles' },
    h('h3', { id: 'profiles-heading' }, 'Saved profiles'),
    h('p', { class: 'hint' }, 'For different roles or places. Only saved when you say so.'),
    profiles.length
      ? h(
          'ul',
          { class: 'plain-list' },
          profiles.map((p) =>
            h(
              'li',
              {},
              h('strong', {}, p.name),
              ' ',
              button('Use', () => controller.data.useProfile(p.id), {
                css: 'link',
                'aria-label': `Use profile ${p.name}`,
              }),
              button(
                'Delete',
                () =>
                  confirmDialog('Delete this profile?', `"${p.name}" is removed from this browser.`, 'Delete', () =>
                    controller.data.removeProfile(p.id),
                  ),
                { css: 'link danger', 'aria-label': `Delete profile ${p.name}` },
              ),
            ),
          ),
        )
      : null,
    button('Save this profile as ...', () =>
      promptDialog('Save this profile', 'Name', '', (name) => controller.data.saveProfileAs(name)),
    ),
  );
}

function companies(controller: Controller, chosen: readonly CompanyBoard[]): HTMLElement {
  const keys = new Set(chosen.map(companyKey));
  const own = chosen.filter((c) => !KNOWN_COMPANIES.some((known) => companyKey(known) === companyKey(c)));
  const { server } = controller.store.get();
  const all: CompanyBoard[] = [
    ...KNOWN_COMPANIES.map(({ platform, company }) => ({ platform, company })),
    ...own,
  ].filter(({ platform }) => isAvailable(COMPANY_PLATFORMS[platform], server));
  const address = h('input', { id: 'company-address', type: 'url', placeholder: 'https://jobs.lever.co/company' });
  return h(
    'details',
    { class: 'companies', 'data-testid': 'companies' },
    h('summary', {}, `Career pages of companies (${chosen.length} chosen)`),
    h('p', { class: 'hint' }, 'Also searches these companies directly. Choose the ones you would like to work for.'),
    h(
      'div',
      { class: 'boards' },
      all.map((company) =>
        checkbox(`company-${companyKey(company)}`, companyName(company), keys.has(companyKey(company)), (on) =>
          controller.search.setCompanies(
            on ? [...chosen, company] : chosen.filter((c) => companyKey(c) !== companyKey(company)),
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'company-address' }, 'Another company: the address of its career page'),
      h(
        'div',
        { class: 'inline' },
        address,
        button('Add', () => controller.search.addCompany(address.value), { 'aria-label': 'Add company' }),
      ),
      h('p', { class: 'hint' }, 'Works for pages on Greenhouse, Ashby, Lever and Recruitee.'),
    ),
  );
}

const healthNote = (health: SourceHealth | undefined): HTMLElement | null => {
  const text = describeHealth(health, dateText);
  return text ? h('span', { class: 'health' }, ` (${text})`) : null;
};

/** Which sites are searched, how, and why others are only linked. */
const siteAccess = (): HTMLElement =>
  h(
    'details',
    { class: 'panel', 'data-testid': 'site-access' },
    h('summary', {}, 'How each job site is reached'),
    h(
      'p',
      { class: 'hint' },
      'Only interfaces that a site documents and allows are used; nothing is collected from its pages.',
    ),
    h(
      'table',
      { class: 'report-table site-table' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          ['Site', 'Way', 'Why'].map((name) => h('th', { scope: 'col' }, name)),
        ),
      ),
      h(
        'tbody',
        {},
        SITE_ACCESS.map((site) =>
          h(
            'tr',
            {},
            h('th', { scope: 'row' }, site.name),
            h('td', {}, ACCESS_LABEL[site.access]),
            h('td', {}, site.why),
          ),
        ),
      ),
    ),
  );

export const profileView: ViewFactory = ({ controller, now }) => {
  const state = controller.store.get();
  const { profile, cvText } = state;
  const handled = (s: AppState, before: AppState) =>
    !changed(s, before, 'profile', 'sources', 'companies', 'profiles', 'cvText', 'server', 'serverWaking');
  if (!profile) return { element: h('section', { class: 'step' }), update: handled };

  const update = (change: Partial<Profile>) => controller.updateProfile({ ...profile, ...change });
  const { preference } = profile;
  /** Emptied preferences are removed: "not set" is not the same as "no". */
  const prefer = (change: { [K in keyof WorkPreference]?: WorkPreference[K] | undefined }) => {
    const merged = Object.fromEntries(
      Object.entries({ ...preference, ...change }).filter(
        ([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0),
      ),
    );
    update({ preference: merged as unknown as WorkPreference });
  };
  const flag = (
    id: string,
    label: string,
    name:
      'remote' | 'onsite' | 'relocate' | 'hybrid' | 'needsVisa' | 'wantsRelocationHelp' | 'englishOnly' | 'lowerLevels',
    fallback = false,
  ) => checkbox(id, label, preference[name] ?? fallback, (on) => prefer({ [name]: on }));

  const coreCount = profile.skills.filter((s) => s.core).length;
  const countryList = (
    id: string,
    label: string,
    codes: readonly string[],
    hint: string,
    onChange: (codes: string[]) => void,
  ) =>
    chipList<string>({
      id,
      label,
      hint,
      items: codes,
      text: (code) => countryByCode(code)?.name ?? code,
      parse: (text) => countryCodeOf(text) ?? undefined,
      onChange,
      placeholder: 'e.g. Germany',
    });

  const element = h(
    'section',
    { class: 'step', 'aria-labelledby': 'profile-heading', 'data-testid': 'profile-step' },
    h('h2', { id: 'profile-heading' }, 'My profile'),
    h(
      'p',
      { class: 'lead' },
      profile.name ? `Read from ${profile.name}'s CV. ` : 'Read from your CV. ',
      'Check it: the search and every score use only what is here.',
    ),
    confidenceNote(profile),

    h(
      'div',
      { class: 'grid' },
      textField('headline', 'Headline', profile.headline, (headline) => update({ headline })),
      selectField(
        'level',
        'Level',
        LEVELS.map((level) => [level, LEVEL_LABELS[level]] as const),
        profile.level,
        (level) => update({ level: level as Level }),
      ),
      numberField(
        'years',
        'Years of experience',
        profile.yearsOfExperience,
        (yearsOfExperience) => update({ yearsOfExperience }),
        { max: 50, step: 0.5, hint: 'All jobs; overlapping ones count once.' },
      ),
      numberField(
        'relevant-years',
        'of these in your main role',
        profile.relevantYears ?? profile.yearsOfExperience,
        (relevantYears) => update({ relevantYears }),
        { max: 50, step: 0.5, hint: 'Compared with the years a job asks for.' },
      ),
    ),
    h(
      'fieldset',
      { class: 'where', 'data-testid': 'wanted-levels' },
      h('legend', {}, 'Levels you want'),
      checkGroup(
        'pref-levels',
        'Only these levels (none: yours and the next ones)',
        LEVELS.map((level) => [level, LEVEL_LABELS[level]] as const),
        preference.levels ?? [],
        (levels) => prefer({ levels }),
      ),
      flag('pref-lower', 'Also jobs below my level, such as entry-level ones', 'lowerLevels'),
    ),
    checkbox('leadership', 'I have led people', profile.leadership ?? false, (leadership) => update({ leadership })),

    chipList<string>({
      id: 'titles',
      label: 'Roles you are looking for',
      hint: 'Most important first. Click a role to put it first.',
      items: profile.titles,
      text: (t) => t,
      parse: (t) => t,
      onToggle: (title) => update({ titles: [title, ...profile.titles.filter((t) => t !== title)] }),
      toggleTitle: 'Put this role first',
      onChange: (titles) => update({ titles }),
      placeholder: 'e.g. Data Analyst',
    }),

    chipList<ProfileSkill>({
      id: 'skills',
      label: `Skills (${profile.skills.length}, ${coreCount} core)`,
      hint: 'Core skills (filled) count more; dotted ones you used only in earlier jobs. Click a skill to switch it between core and other.',
      items: profile.skills,
      text: (s) => s.name,
      chipClass: (s) =>
        [s.core ? 'core' : '', s.current === false ? 'past' : ''].filter(Boolean).join(' ') || undefined,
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
      h('legend', {}, 'Where you live'),
      h(
        'div',
        { class: 'field-row' },
        textField('city', 'City', profile.city ?? '', (text) => {
          const { city: _old, ...rest } = profile;
          controller.updateProfile(text.trim() ? { ...rest, city: text.trim() } : rest);
        }),
        selectField('country', 'Country', countryOptions('Not set'), profile.countryCode ?? '', (code) => {
          const { countryCode: _old, ...rest } = profile;
          controller.updateProfile(code ? { ...rest, countryCode: code } : rest);
        }),
      ),
    ),
    h(
      'fieldset',
      { class: 'where' },
      h('legend', {}, 'How you want to work'),
      h(
        'div',
        { class: 'checks' },
        flag('pref-remote', 'Remote', 'remote'),
        preference.remote
          ? h(
              'div',
              { class: 'checks nested' },
              checkbox(
                'pref-worldwide',
                'open to people everywhere',
                preference.remoteWorldwide ?? true,
                (remoteWorldwide) => prefer({ remoteWorldwide }),
              ),
              checkbox(
                'pref-from-home',
                'limited to places that include my country',
                preference.remoteFromHome ?? true,
                (remoteFromHome) => prefer({ remoteFromHome }),
              ),
            )
          : null,
        checkbox('pref-onsite', 'On-site in my country', preference.onsite, (onsite) => prefer({ onsite })),
        checkbox('pref-hybrid', 'Hybrid in my country', preference.hybrid ?? preference.onsite, (hybrid) =>
          prefer({ hybrid }),
        ),
        flag('pref-relocate', 'Open to relocating abroad', 'relocate'),
      ),
      preference.relocate
        ? h(
            'div',
            { class: 'nested', 'data-testid': 'relocation' },
            countryList(
              'targets',
              'Countries you would move to',
              preference.targetCountries ?? [],
              'None: any country.',
              (targetCountries) => prefer({ targetCountries }),
            ),
            chipList<string>({
              id: 'target-cities',
              label: 'Cities you prefer there',
              items: preference.targetCities ?? [],
              text: (city) => city,
              parse: (text) => cityMatcher().find(text)[0]?.name.split('|')[0] ?? text,
              onChange: (targetCities) => prefer({ targetCities }),
              placeholder: 'e.g. Berlin',
            }),
            h(
              'div',
              { class: 'checks' },
              flag('pref-visa', 'I need visa sponsorship', 'needsVisa'),
              flag('pref-help', 'I would like help with relocation', 'wantsRelocationHelp'),
            ),
          )
        : null,
      countryList(
        'permits',
        'Other countries where you may already work',
        preference.authorizedCountries ?? [],
        'Besides the country you live in.',
        (authorizedCountries) => prefer({ authorizedCountries }),
      ),
      h('div', { class: 'checks' }, flag('pref-english', 'Only jobs that can be done in English', 'englishOnly')),
    ),
    h(
      'details',
      { class: 'conditions', 'data-testid': 'conditions' },
      h('summary', {}, 'Contract, salary, working hours and notice'),
      checkGroup(
        'pref-employment',
        'Kinds of contract (none: all)',
        EMPLOYMENT_TYPES.map((t) => [t, t.charAt(0).toUpperCase() + t.slice(1)] as const),
        preference.employment ?? [],
        (employment) => prefer({ employment }),
      ),
      h(
        'div',
        { class: 'form-grid' },
        numberField(
          'pref-salary',
          'Lowest yearly salary',
          preference.salary?.min ?? 0,
          (min) => prefer({ salary: min > 0 ? { min, currency: preference.salary?.currency ?? 'EUR' } : undefined }),
          { step: 1000 },
        ),
        selectField(
          'pref-currency',
          'Currency',
          CURRENCIES.map((c) => [c, c]),
          preference.salary?.currency ?? 'EUR',
          (currency) => prefer({ salary: preference.salary ? { ...preference.salary, currency } : undefined }),
        ),
        ...(['from', 'to'] as const).map((side) =>
          selectField(
            `pref-zone-${side}`,
            side === 'from' ? 'Time zones you can work in, from' : 'to',
            [
              ['', 'Any'],
              ...Array.from({ length: 25 }, (_, i) => i - 12).map(
                (n) => [String(n), `UTC${n < 0 ? '−' : '+'}${Math.abs(n)}`] as const,
              ),
            ],
            preference.timeZones ? String(preference.timeZones[side]) : '',
            (value) => {
              const n = Number(value);
              const zones = preference.timeZones ?? { from: n, to: n };
              const next = { ...zones, [side]: n };
              // The other end moves along when it would be on the wrong side.
              prefer({
                timeZones:
                  value === ''
                    ? undefined
                    : {
                        from: Math.min(next.from, side === 'to' ? n : 14),
                        to: Math.max(next.to, side === 'from' ? n : -12),
                      },
              });
            },
          ),
        ),
        numberField(
          'pref-notice',
          'Notice period in weeks',
          preference.noticeWeeks ?? 0,
          (weeks) => prefer({ noticeWeeks: weeks || undefined }),
          { max: 52, hint: 'Used in letters and interview preparation.' },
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
      SOURCE_INFO.filter((info) => isAvailable(info, state.server)).map((info) =>
        checkbox(
          `source-${info.id}`,
          [`${info.name}: ${info.description}`, healthNote(state.health[info.name])],
          state.sources.includes(info.id),
          (on) =>
            controller.setSources(on ? [...state.sources, info.id] : state.sources.filter((id) => id !== info.id)),
        ),
      ),
      state.serverWaking
        ? h('p', { class: 'hint', role: 'status' }, 'More boards appear when the server is awake (up to a minute).')
        : null,
    ),
    siteAccess(),
    companies(controller, state.companies),
    cvText ? cvDetails(controller, cvText, now()) : null,

    h(
      'div',
      { class: 'actions' },
      button('Find jobs', () => void controller.findJobs(), { css: 'primary', 'data-testid': 'find-jobs' }),
      button('Create a resume for a job', () => controller.goTo('resume')),
      button('Use another CV', () => controller.goTo('cv')),
    ),
    namedProfiles(controller, state),
  );
  return { element, update: handled };
};
