/** Cover Letter: written from facts of the CV and the job, with the user's own reason for applying. */
import type { LetterDraft } from '../../app/store';
import {
  DEFAULT_LETTER_OPTIONS,
  LETTER_STYLES,
  letterFileName,
  type LetterOptions,
  type LetterStyle,
} from '../../letter/letter';
import { letterBlocks } from '../../resume/blocks';
import { DEFAULT_TEMPLATE } from '../../resume/templates';
import { assistantBox } from '../components/assistant-box';
import { documentPanel } from '../components/document-panel';
import { areaField, button, checkbox, selectField, textField } from '../components/forms';
import { paper } from '../components/paper';
import { h, mount } from '../dom';
import { exportButtons } from '../export';
import { changed, type ViewFactory } from '../view';

export const letterView: ViewFactory = ({ controller }) => {
  const state = controller.store.get();
  const { letter, cvText } = state;
  const preview = h('div', {});
  const versions = documentPanel(controller, 'letter', (id) => controller.letters.openVersion(id));
  const current = (): LetterDraft | undefined => controller.store.get().letter;
  const show = () => {
    const draft = current();
    if (draft) mount(preview, paper(letterBlocks(draft.text), DEFAULT_TEMPLATE, 'Letter preview'));
  };

  const form = (): HTMLElement => {
    // Collected here and used when the letter is written: writing on every key would undo the user's edits.
    const target = { ...(letter?.target ?? { title: '', company: '', text: '' }) };
    let options: LetterOptions = letter?.options ?? DEFAULT_LETTER_OPTIONS;
    const set = (change: Partial<LetterOptions>) => (options = { ...options, ...change });
    return h(
      'section',
      { class: 'panel', 'aria-labelledby': 'letter-facts', 'data-testid': 'letter-form' },
      h('h3', { id: 'letter-facts' }, 'What it is for'),
      h(
        'div',
        { class: 'form-grid' },
        textField('l-title', 'Job title', target.title, (v) => (target.title = v), {
          live: true,
          placeholder: 'Empty: a general letter',
        }),
        textField('l-company', 'Company', target.company, (v) => (target.company = v), { live: true }),
        textField('l-manager', 'Hiring manager', options.hiringManager, (hiringManager) => set({ hiringManager }), {
          live: true,
        }),
        selectField('l-style', 'Style', Object.entries(LETTER_STYLES), options.style, (style) =>
          set({ style: style as LetterStyle }),
        ),
      ),
      areaField('l-text', 'Job description', target.text, (v) => (target.text = v), { rows: 4 }),
      areaField(
        'l-motivation',
        'Why this job? In your own words',
        options.motivation,
        (motivation) => set({ motivation }),
        {
          rows: 3,
          hint: 'A CV cannot say this, so it is left out when you leave it empty.',
        },
      ),
      textField('l-available', 'When you can start', options.availability, (availability) => set({ availability }), {
        live: true,
        hint: 'Empty: your notice period, when it is in your profile.',
      }),
      h(
        'div',
        { class: 'checks' },
        checkbox(
          'l-move',
          'Mention moving, when the job is elsewhere',
          options.mentionRelocation,
          (mentionRelocation) => set({ mentionRelocation }),
        ),
        checkbox('l-permit', 'Mention my right to work', options.mentionWorkRight, (mentionWorkRight) =>
          set({ mentionWorkRight }),
        ),
      ),
      h(
        'div',
        { class: 'actions' },
        button(
          letter ? 'Write again' : 'Write the letter',
          () =>
            controller.letters.create(
              target,
              // The place belongs to the job the letter was opened with.
              target.title === letter?.target.title ? letter.location : undefined,
              options,
            ),
          { css: 'primary', 'data-testid': 'write-letter' },
        ),
      ),
      letter ? h('p', { class: 'hint' }, 'Edits you made to the text are kept as a saved version.') : null,
    );
  };

  const editor = (draft: LetterDraft): HTMLElement => {
    const text = h('textarea', {
      id: 'letter-text',
      rows: 22,
      oninput: (e: Event) => controller.letters.edit((e.target as HTMLTextAreaElement).value),
    });
    text.value = draft.text;
    return h(
      'div',
      {},
      draft.hints.length
        ? h(
            'div',
            { class: 'notice', 'data-testid': 'letter-hints' },
            h('strong', {}, 'Worth adding by hand'),
            h(
              'ul',
              {},
              draft.hints.map((hint) => h('li', {}, hint)),
            ),
          )
        : null,
      h('div', { class: 'field' }, h('label', { for: 'letter-text' }, 'Letter'), text),
      assistantBox(
        controller,
        'improve-letter',
        'Improve the wording',
        () => current()?.text ?? '',
        (better) => {
          text.value = better;
          controller.letters.edit(better);
        },
      ),
    );
  };

  const content = (): (Node | null)[] => {
    if (!cvText && !letter) {
      return [
        h(
          'div',
          { class: 'empty', 'data-testid': 'cv-needed' },
          h(
            'p',
            {},
            'A letter is written from your CV, so choose that first. Its text is not kept when the page is closed or reloaded, unless you allow that in the settings.',
          ),
          button('Choose your CV', () => controller.goTo('cv'), { css: 'primary' }),
        ),
        versions,
      ];
    }
    if (!letter) return [form(), versions];
    show();
    return [
      h(
        'div',
        { class: 'no-print' },
        cvText
          ? h('details', { 'data-testid': 'letter-options' }, h('summary', {}, 'Job, style and facts'), form())
          : null,
      ),
      h(
        'div',
        { class: 'no-print actions' },
        button('Save version', () => {
          const saved = controller.letters.saveVersion();
          if (saved) controller.store.update({ status: { kind: 'idle', message: `Saved as "${saved.name}".` } });
        }),
      ),
      exportButtons({
        blocks: () => letterBlocks(current()?.text ?? ''),
        text: () => current()?.text ?? '',
        template: () => DEFAULT_TEMPLATE,
        fileName: (extension) => letterFileName(state.profile?.name, letter.target, extension),
      }),
      h('div', { class: 'resume-layout' }, h('div', { class: 'no-print' }, editor(letter)), preview),
      versions,
    ];
  };

  return {
    element: h(
      'section',
      { class: 'step', 'aria-labelledby': 'letter-heading', 'data-testid': 'letter-step' },
      h('h2', { id: 'letter-heading', class: 'no-print' }, 'Cover letter'),
      h(
        'p',
        { class: 'lead no-print' },
        letter?.target.title
          ? `For ${[letter.target.title, letter.target.company].filter(Boolean).join(' at ')}. Every statement comes from your CV or from you.`
          : 'For one job or in general. Every statement comes from your CV or from you.',
      ),
      content(),
    ),
    update: (next, before) => {
      if (
        next.letter?.revision !== before.letter?.revision ||
        next.settings.keepDocuments !== before.settings.keepDocuments ||
        changed(next, before, 'cvText', 'assistantReady') ||
        next.documents.length !== before.documents.length
      )
        return false;
      if (next.letter !== before.letter) show();
      return true;
    },
  };
};
