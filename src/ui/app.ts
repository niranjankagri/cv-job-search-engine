/**
 * The page: header, step navigation, status line, the current step, and the footer with the job boards' credits
 * and "Forget everything". Re-renders the step when the step or its data changes; on the results step only the
 * list is rebuilt when filters or saved jobs change.
 */
import type { Controller } from '../app/controller';
import type { AppState, Step } from '../app/store';
import { SOURCE_INFO } from '../jobs/source-factory';
import { h, mount } from './dom';
import { cvStep } from './components/cv-step';
import { profileStep } from './components/profile-step';
import { renderList, resultsStep } from './components/results-step';
import { renderResume, resumeStep } from './components/resume-step';

const STEPS: ReadonlyArray<[Step, string]> = [
  ['cv', 'CV'],
  ['profile', 'Profile'],
  ['results', 'Jobs'],
  ['resume', 'Resume'],
];

export function startApp(root: HTMLElement, controller: Controller, now: () => Date = () => new Date()): void {
  const nav = h('nav', { class: 'steps', 'aria-label': 'Steps' });
  const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite', 'data-testid': 'status' });
  const main = h('main', { id: 'main' });
  let list: HTMLElement | undefined;
  let resumeView: HTMLElement | undefined;

  const footer = h(
    'footer',
    {},
    h(
      'p',
      {},
      'Jobs from ',
      SOURCE_INFO.flatMap((info, i) => [
        h('a', { href: info.homepage, target: '_blank', rel: 'noopener' }, info.name),
        i < SOURCE_INFO.length - 1 ? ', ' : '',
      ]),
      '. Every posting links to its original page; apply there.',
    ),
    h(
      'p',
      {},
      'Your CV is read, and resumes are written, in this browser; nothing is sent anywhere. The profile and saved jobs stay in this browser. ',
      h(
        'button',
        { type: 'button', class: 'link danger', 'data-testid': 'forget', onclick: () => controller.forgetEverything() },
        'Forget everything',
      ),
    ),
  );

  mount(
    root,
    h(
      'header',
      {},
      h(
        'div',
        { class: 'brand' },
        h('span', { class: 'logo', 'aria-hidden': 'true' }, 'CV'),
        h(
          'div',
          {},
          h('h1', {}, 'CV Job Search'),
          h('p', { class: 'tagline' }, 'Jobs ranked for your CV, with the reasons. A resume for each one.'),
        ),
      ),
      nav,
    ),
    status,
    main,
    footer,
  );

  const renderNav = (state: AppState) => {
    mount(
      nav,
      h(
        'ol',
        {},
        STEPS.map(([step, label], i) => {
          const reachable =
            step === 'cv' ||
            ((step === 'profile' || step === 'resume') && !!state.profile) ||
            (step === 'results' && state.results.length > 0);
          return h(
            'li',
            {},
            h(
              'button',
              {
                type: 'button',
                'aria-current': state.step === step ? 'step' : undefined,
                disabled: !reachable,
                onclick: () => controller.goTo(step),
              },
              h('span', { class: 'step-number' }, `${i + 1}.`),
              ` ${label}`,
            ),
          );
        }),
      ),
    );
  };

  const renderStep = (state: AppState) => {
    // Keep the keyboard focus on the same control across a re-render (chip inputs, checkboxes).
    const focusedId = document.activeElement instanceof HTMLElement ? document.activeElement.id : '';
    list = undefined;
    resumeView = undefined;
    if (state.step === 'cv') mount(main, cvStep(controller));
    else if (state.step === 'profile') mount(main, profileStep(controller));
    else if (state.step === 'resume') {
      const resume = resumeStep(controller);
      resumeView = resume.view;
      mount(main, resume.element);
    } else {
      const results = resultsStep(controller, now());
      list = results.list;
      mount(main, results.element);
    }
    if (focusedId) document.getElementById(focusedId)?.focus();
  };

  const renderStatus = (state: AppState) => {
    status.textContent = state.status.message;
    status.className = `status ${state.status.kind}`;
    root.setAttribute('aria-busy', state.status.kind === 'busy' ? 'true' : 'false');
  };

  controller.store.subscribe((state, previous) => {
    if (state.status !== previous.status) renderStatus(state);
    const stepChanged =
      state.step !== previous.step ||
      (state.step === 'profile' && (state.profile !== previous.profile || state.sources !== previous.sources)) ||
      (state.step === 'results' && (state.outcomes !== previous.outcomes || state.profile !== previous.profile)) ||
      (state.step === 'resume' && state.resume?.revision !== previous.resume?.revision);
    if (stepChanged) {
      renderNav(state);
      renderStep(state);
      if (state.step !== previous.step) {
        // Move focus to the new step's heading, so keyboard and screen reader users start there.
        const heading = main.querySelector('h2');
        heading?.setAttribute('tabindex', '-1');
        heading?.focus();
      }
    } else if (
      list &&
      (state.results !== previous.results || state.filters !== previous.filters || state.saved !== previous.saved)
    ) {
      renderList(list, controller, now());
    } else if (resumeView && state.resume !== previous.resume) {
      // The user is typing: refresh what depends on the text, leave the editor (and the cursor) alone.
      renderResume(resumeView, controller);
    }
    if (state.jobs !== previous.jobs || state.profile !== previous.profile) renderNav(state);
  });

  const state = controller.store.get();
  renderNav(state);
  renderStep(state);
  renderStatus(state);
}
