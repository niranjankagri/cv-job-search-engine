/** Settings: look, how jobs are scored, privacy, and the user's data (backup, restore, delete). */
import { allSignals } from '../../app/actions/recommendation-actions';
import type { Theme } from '../../app/settings';
import { FEEDBACK } from '../../recommend/feedback';
import { STRENGTHS, type Strength } from '../../recommend/preferences';
import { DEFAULT_LIMITS, type ScoreLimits } from '../../match/limits';
import { DEFAULT_WEIGHTS, type Weights } from '../../match/scorer';
import { confirmDialog } from '../components/dialog';
import { button, checkbox, selectField } from '../components/forms';
import { dateText, h, jobName } from '../dom';
import { downloadFile } from '../download';
import { changed, type ViewFactory } from '../view';

const WEIGHT_LABEL: Readonly<Record<keyof Weights, string>> = {
  skills: 'Skills',
  title: 'Role',
  duties: 'Responsibilities',
  level: 'Experience and level',
  place: 'Location',
  age: 'Freshness of the posting',
  background: 'Industry and leadership',
  salary: 'Salary',
};

const LIMIT_LABEL: Readonly<Record<keyof ScoreLimits, string>> = {
  unrelated: 'Another profession',
  genericSkills: 'Only general skills in common',
  missingRequired: 'Several required skills missing',
  thinPosting: 'A posting that says very little',
  language: 'A required language you lack',
  careerStart: 'For beginners, and you are experienced',
  overqualified: 'Below your level, or not one you chose',
  underqualified: 'Far above your experience',
};

const KIND = { cv: 'CV', resume: 'Resume', letter: 'Cover letter' } as const;

export const settingsView: ViewFactory = ({ controller, now }) => {
  const state = controller.store.get();
  const { settings, documents, assistantReady, server, accessCode } = state;
  const set = controller.data.setSettings.bind(controller.data);
  const signals = settings.learnPreferences ? allSignals(state) : [];
  const feedback = Object.entries(state.feedback);
  const total = Object.values(settings.weights).reduce((sum, weight) => sum + weight, 0) || 1;

  const slider = (id: string, label: string, value: number, note: string, onChange: (value: number) => void) =>
    h(
      'div',
      { class: 'weight' },
      h('label', { for: id }, label),
      h('input', {
        id,
        type: 'range',
        min: 0,
        max: 100,
        step: 5,
        value: String(value),
        onchange: (e: Event) => onChange(Number((e.target as HTMLInputElement).value)),
      }),
      h('span', { class: 'hint' }, note),
    );
  const weight = (name: keyof Weights): HTMLElement => {
    const value = settings.weights[name];
    return slider(`weight-${name}`, WEIGHT_LABEL[name], value, `${Math.round((100 * value) / total)}%`, (next) =>
      set({ weights: { ...settings.weights, [name]: next } }),
    );
  };
  const limit = (name: keyof ScoreLimits): HTMLElement => {
    const value = settings.limits[name];
    return slider(`limit-${name}`, LIMIT_LABEL[name], value, value === 100 ? 'off' : String(value), (next) =>
      set({ limits: { ...settings.limits, [name]: next } }),
    );
  };

  const file = h('input', {
    id: 'backup-file',
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
  });
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    confirmDialog(
      'Restore this backup?',
      'It replaces the profile, saved jobs, applications and settings in this browser.',
      'Restore',
      () => void chosen.text().then((text) => controller.data.importBackup(text)),
    );
    file.value = '';
  });

  const section = (id: string, title: string, ...children: (Node | null)[]) =>
    h('section', { class: 'panel', 'aria-labelledby': id }, h('h3', { id }, title), ...children);

  const element = h(
    'section',
    { class: 'step settings', 'aria-labelledby': 'settings-heading', 'data-testid': 'settings-step' },
    h('h2', { id: 'settings-heading' }, 'Settings'),
    section(
      'look-heading',
      'Look',
      selectField(
        'theme',
        'Colours',
        [
          ['system', 'As on this device'],
          ['light', 'Light'],
          ['dark', 'Dark'],
        ],
        settings.theme,
        (theme) => set({ theme: theme as Theme }),
      ),
      checkbox('compact', 'Compact job cards', settings.compactCards, (compactCards) => set({ compactCards })),
      checkbox('logos', "Show company logos (loaded from the job boards' servers)", settings.showLogos, (showLogos) =>
        set({ showLogos }),
      ),
    ),
    section(
      'weights-heading',
      'What counts in the score',
      h(
        'p',
        { class: 'hint' },
        'Something a posting does not mention is left out of its score. The limits below apply after the weights.',
      ),
      ...(Object.keys(DEFAULT_WEIGHTS) as (keyof Weights)[]).map(weight),
      button('Back to the usual weights', () => set({ weights: DEFAULT_WEIGHTS })),
    ),
    section(
      'limits-heading',
      'Highest score for a serious mismatch',
      h(
        'p',
        { class: 'hint' },
        'Such a job may share many skills with you and still be the wrong one. 70 and more is a strong match, 50 a good one; 100 means no limit.',
      ),
      ...(Object.keys(DEFAULT_LIMITS) as (keyof ScoreLimits)[]).map(limit),
      button('Back to the usual limits', () => set({ limits: DEFAULT_LIMITS })),
    ),
    section(
      'recommendations-heading',
      'Personal recommendations',
      h(
        'p',
        { class: 'hint' },
        'Jobs you save, dismiss, apply to or comment on can change the order of your results. It is worked out in this browser. Scores stay as they are, no job is hidden by it, and a job you cannot take is never moved up.',
      ),
      checkbox('learn', 'Learn from my choices', settings.learnPreferences, (learnPreferences) =>
        set({ learnPreferences }),
      ),
      settings.learnPreferences
        ? selectField(
            'strength',
            'How much it may change the order',
            [
              ['light', `A little (${STRENGTHS.light} points)`],
              ['normal', `Clearly (${STRENGTHS.normal} points)`],
              ['strong', `Strongly (${STRENGTHS.strong} points)`],
            ],
            settings.preferenceStrength,
            (strength) => set({ preferenceStrength: strength as Strength }),
          )
        : null,
      settings.learnPreferences
        ? signals.length
          ? h(
              'ul',
              { class: 'plain-list signals', 'data-testid': 'signals' },
              signals.map((signal) =>
                h(
                  'li',
                  {},
                  checkbox(
                    `signal-${signal.id}`,
                    [
                      h('strong', {}, `${signal.label}: ${signal.weight > 0 ? 'higher' : 'lower'} `),
                      h('span', { class: 'hint' }, `(${signal.because})`),
                    ],
                    !state.mutedSignals.includes(signal.id),
                    (on) => controller.recommendations.setMuted(signal.id, !on),
                  ),
                ),
              ),
            )
          : h('p', { class: 'hint' }, 'Nothing learned yet. Save jobs, or use "More" on a job to say what suits you.')
        : null,
      feedback.length
        ? h(
            'details',
            { 'data-testid': 'feedback' },
            h('summary', {}, `Your feedback (${feedback.length})`),
            h(
              'ul',
              { class: 'plain-list' },
              feedback.map(([id, { kind, facts }]) =>
                h(
                  'li',
                  {},
                  `${FEEDBACK[kind]}: ${jobName(facts.title, facts.company)} `,
                  button('Take back', () => controller.recommendations.withdraw(id), {
                    css: 'link',
                    'aria-label': `Take back feedback on ${facts.title}`,
                  }),
                ),
              ),
            ),
          )
        : null,
      feedback.length || state.mutedSignals.length
        ? button('Forget what was learned', () =>
            confirmDialog(
              'Forget your feedback?',
              'Your feedback on jobs is removed. Saved jobs and applications are kept.',
              'Forget it',
              () => controller.recommendations.reset(),
            ),
          )
        : null,
    ),
    section(
      'privacy-heading',
      'Privacy',
      h(
        'ul',
        {},
        h(
          'li',
          {},
          'Your CV is read in this browser. Its text, your name and your contact details are not sent anywhere, unless you switch on the language model on the server below and ask it about a text that holds them.',
        ),
        h(
          'li',
          {},
          'A search sends the names of your roles and sometimes of a skill or country to the job boards you chose, like typing them into their search box. As with every website, they also see your internet address.',
        ),
        h(
          'li',
          {},
          'Links to other job sites carry the role and place in their address. They open only when you press them.',
        ),
        h(
          'li',
          {},
          'What is remembered lies unencrypted in this browser: people who use the same browser account can see it, and clearing the browsing data removes it. A backup keeps it safe.',
        ),
      ),
      checkbox(
        'remember',
        'Remember my profile, saved jobs and applications in this browser',
        settings.remember,
        (on) => {
          if (on) set({ remember: true });
          else {
            confirmDialog(
              'Stop remembering?',
              'What is stored in this browser is removed. It stays on this page until you close it.',
              'Stop remembering',
              () => set({ remember: false }),
            );
            // Unchanged until it is confirmed.
            const box = document.getElementById('remember');
            if (box instanceof HTMLInputElement) box.checked = true;
          }
        },
      ),
      checkbox(
        'keep-documents',
        'Also keep the text of my CV, resumes and letters',
        settings.keepDocuments,
        (keepDocuments) => set({ keepDocuments }),
      ),
    ),
    section(
      'assistant-heading',
      'Help from a language model',
      h(
        'p',
        { class: 'hint' },
        'Optional, and everything works without it. The model built into some browsers runs on this computer, so nothing is sent anywhere.',
      ),
      checkbox('assistant', "Use the browser's own language model", settings.useAssistant, (useAssistant) => {
        set({ useAssistant });
        void controller.checkAssistant();
      }),
      server?.assistant && controller.serverAssistant
        ? h(
            'div',
            { 'data-testid': 'server-assistant' },
            checkbox(
              'server-assistant',
              `Use the language model on the server: ${server.assistant}`,
              settings.useServerAssistant,
              (useServerAssistant) => {
                set({ useServerAssistant });
                void controller.checkAssistant();
              },
            ),
            h('p', { class: 'hint' }, controller.serverAssistant.privacy),
            settings.useServerAssistant
              ? h(
                  'label',
                  { class: 'field', for: 'access-code' },
                  'Access code (from the owner of this server; stored in this browser, not in backups)',
                  h('input', {
                    id: 'access-code',
                    type: 'password',
                    autocomplete: 'off',
                    value: accessCode,
                    onchange: (e: Event) => controller.setAccessCode((e.target as HTMLInputElement).value),
                  }),
                )
              : null,
          )
        : null,
      settings.useAssistant || settings.useServerAssistant
        ? h(
            'p',
            { role: 'status', 'data-testid': 'assistant-state' },
            assistantReady
              ? 'Ready. Look for its buttons next to your texts.'
              : settings.useServerAssistant && server?.assistant
                ? 'Enter the access code to use it.'
                : 'This browser has no model that is ready. The app goes on without it.',
          )
        : null,
    ),
    section(
      'data-heading',
      'Your data',
      h(
        'div',
        { class: 'actions' },
        button('Download a backup', () =>
          downloadFile(
            `cv-job-search-backup-${now().toISOString().slice(0, 10)}.json`,
            'application/json',
            controller.data.exportBackup(),
          ),
        ),
        file,
        button('Restore a backup', () => file.click()),
      ),
      h(
        'p',
        { class: 'hint' },
        'The backup holds everything on this page, also your documents. Keep it somewhere private.',
      ),
      documents.length
        ? h(
            'ul',
            { class: 'plain-list', 'data-testid': 'documents' },
            documents.map((d) =>
              h(
                'li',
                {},
                `${KIND[d.kind]}: ${d.name} `,
                h('span', { class: 'hint' }, dateText(d.savedAt)),
                ' ',
                button(
                  'Delete',
                  () =>
                    confirmDialog('Delete this document?', `"${d.name}" cannot be brought back.`, 'Delete', () =>
                      controller.data.removeDocument(d.id),
                    ),
                  { css: 'link danger', 'aria-label': `Delete ${d.name}` },
                ),
              ),
            ),
          )
        : null,
      button(
        'Forget everything',
        () =>
          confirmDialog(
            'Forget everything?',
            'Profile, saved jobs, applications, notes, documents and settings are removed from this browser. Without a backup they cannot be brought back.',
            'Forget everything',
            () => controller.forgetEverything(),
          ),
        { css: 'danger', 'data-testid': 'forget-all' },
      ),
    ),
  );
  return {
    element,
    update: (next, before) =>
      !changed(
        next,
        before,
        'settings',
        'documents',
        'feedback',
        'mutedSignals',
        'assistantReady',
        'server',
        'accessCode',
      ),
  };
};
