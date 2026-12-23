/**
 * The start page with the two ways to begin: find jobs with a CV (a file, pasted text or a sample), or write a resume
 * for a job description. With a description given, reading the CV leads straight to the resume.
 */
import type { Controller } from '../../app/controller';
import { h } from '../dom';
import { icon } from '../icons';
import type { ViewFactory } from '../view';
import { button } from '../components/forms';

export const SAMPLES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'software-tester', label: 'Software tester (India)' },
  { id: 'nurse', label: 'Nurse (Denmark)' },
  { id: 'marketing-manager', label: 'Marketing manager (Germany)' },
];

function jobPanel(controller: Controller): HTMLElement {
  const pending = controller.store.get().pendingTarget;
  // A job chosen from the results keeps its title and company while its text is edited here.
  const target = () => ({ title: pending?.title ?? '', company: pending?.company ?? '', text: text.value });
  const text = h('textarea', {
    id: 'job-text',
    rows: 9,
    placeholder: 'Paste the job description here',
    oninput: () => controller.setPendingTarget(text.value.trim() ? target() : undefined),
  });
  text.value = pending?.text ?? '';
  return h(
    'section',
    { class: 'panel journey', 'aria-labelledby': 'job-heading', 'data-testid': 'job-panel' },
    h('h3', { id: 'job-heading' }, icon('resume'), 'Create a resume using a job description'),
    h(
      'p',
      { class: 'hint' },
      'Found a job on LinkedIn, Indeed or a company page? Paste it, then choose your CV: it is rewritten around that job, using only what it says.',
    ),
    h('div', { class: 'field' }, h('label', { for: 'job-text' }, 'Job description (optional)'), text),
    h(
      'button',
      {
        type: 'button',
        class: 'secondary',
        'data-testid': 'request-resume',
        onclick: () => {
          controller.requestResume(target());
          // Still here means the CV is missing: go to where it is chosen.
          if (text.value.trim()) document.getElementById('cv-file')?.focus();
        },
      },
      'Create resume from this',
    ),
  );
}

export const startView: ViewFactory = ({ controller }) => {
  const { profile } = controller.store.get();
  const fileInput = h('input', {
    id: 'cv-file',
    type: 'file',
    accept:
      '.pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain',
    class: 'visually-hidden',
    onchange: () => {
      const file = fileInput.files?.[0];
      if (file) void controller.readCvFile(file);
    },
  });

  const drop = h(
    'label',
    { for: 'cv-file', class: 'drop-zone', 'data-testid': 'drop-zone' },
    h('strong', {}, 'Choose your CV'),
    h('span', {}, 'or drop it here. PDF, Word (.docx) or text.'),
  );
  drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop.classList.add('dragging');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('dragging');
    const file = event.dataTransfer?.files[0];
    if (file) void controller.readCvFile(file);
  });

  const pasted = h('textarea', {
    id: 'cv-text',
    rows: 8,
    placeholder: 'Paste the text of your CV here',
    'aria-label': 'CV text',
  });

  const element = h(
    'section',
    { class: 'step', 'aria-labelledby': 'cv-heading', 'data-testid': 'cv-step' },
    h('h2', { id: 'cv-heading' }, 'Where do you want to start?'),
    h(
      'p',
      { class: 'lead' },
      'Your CV is read in this browser and is not uploaded. A search sends only role and skill names to the job boards.',
    ),
    profile
      ? h(
          'div',
          { class: 'panel continue', 'data-testid': 'continue' },
          h(
            'p',
            {},
            `You already have a profile${profile.titles[0] ? `: ${profile.titles[0]}` : ''}. A new CV replaces it.`,
          ),
          button('Go on with it', () => controller.goTo('profile')),
        )
      : null,
    h(
      'div',
      { class: 'start-grid' },
      h(
        'section',
        { class: 'panel journey', 'aria-labelledby': 'find-heading' },
        h('h3', { id: 'find-heading' }, icon('results'), 'Find jobs using my CV'),
        h(
          'p',
          { class: 'hint' },
          'It becomes a profile of roles, skills, experience, languages and place. You check it, then jobs from free boards are ranked for you, with the reasons.',
        ),
        fileInput,
        drop,
        h('div', { class: 'or' }, 'or'),
        pasted,
        h(
          'div',
          { class: 'actions' },
          h(
            'button',
            { type: 'button', class: 'primary', onclick: () => controller.readCv(pasted.value) },
            'Read this text',
          ),
        ),
      ),
      jobPanel(controller),
    ),
    h(
      'div',
      { class: 'samples' },
      h('span', {}, 'No CV at hand? Try a sample: '),
      SAMPLES.map((sample) =>
        h(
          'button',
          {
            type: 'button',
            class: 'link',
            'data-sample': sample.id,
            onclick: () => void controller.readSample(sample.id),
          },
          sample.label,
        ),
      ),
    ),
  );
  return { element, update: () => true };
};
