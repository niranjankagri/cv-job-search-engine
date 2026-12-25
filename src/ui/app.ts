/**
 * The frame around every page: brand, navigation, messages and the footer. It shows the view of the current step and
 * passes on state changes. A view updates itself, or answers that it wants to be built again; then the focus, opened
 * parts and the scroll position are carried over.
 */
import type { Controller } from '../app/controller';
import type { AppState, Step } from '../app/store';
import { isAvailable, SOURCE_INFO } from '../jobs/source-factory';
import { hasUnkeptWork } from './components/document-panel';
import { emptyState } from './components/empty';
import { button } from './components/forms';
import { h, mount } from './dom';
import { icon, type IconName } from './icons';
import { hashOf } from './router';
import type { View, ViewContext, ViewFactory } from './view';
import { dashboardView } from './views/dashboard-view';
import { interviewView } from './views/interview-view';
import { letterView } from './views/letter-view';
import { profileView } from './views/profile-view';
import { resultsView } from './views/results-view';
import { resumeView } from './views/resume-view';
import { savedView } from './views/saved-view';
import { settingsView } from './views/settings-view';
import { startView } from './views/start-view';
import { trackerView } from './views/tracker-view';

interface Page {
  readonly label: string;
  readonly icon: IconName;
  readonly view: ViewFactory;
  /** Shows nothing useful without a profile. */
  readonly needsProfile?: boolean;
}

const PAGES: Readonly<Record<Step, Page>> = {
  cv: { label: 'Start', icon: 'start', view: startView },
  dashboard: { label: 'Dashboard', icon: 'dashboard', view: dashboardView },
  profile: { label: 'My Profile', icon: 'profile', view: profileView, needsProfile: true },
  results: { label: 'Discover Jobs', icon: 'results', view: resultsView, needsProfile: true },
  saved: { label: 'Saved Jobs', icon: 'saved', view: savedView },
  tracker: { label: 'Application Tracker', icon: 'tracker', view: trackerView },
  resume: { label: 'Resume Builder', icon: 'resume', view: resumeView },
  letter: { label: 'Cover Letter', icon: 'letter', view: letterView },
  interview: { label: 'Interview Preparation', icon: 'interview', view: interviewView },
  settings: { label: 'Settings', icon: 'settings', view: settingsView },
};

/** Pages that stay as they were left: a long list of jobs with its opened descriptions. */
const KEPT: readonly Step[] = ['results'];
/** A message that is no error leaves by itself. */
const MESSAGE_TIME = 8000;

export function startApp(root: HTMLElement, controller: Controller, now: () => Date = () => new Date()): void {
  const context: ViewContext = { controller, now };
  const links = new Map<Step, { link: HTMLAnchorElement; count: HTMLElement }>();
  const menu = h('button', { type: 'button', class: 'menu', 'aria-expanded': 'false', 'aria-controls': 'pages' });
  const list = h(
    'ul',
    { id: 'pages' },
    (Object.entries(PAGES) as [Step, Page][]).map(([step, page]) => {
      const count = h('span', { class: 'nav-count' });
      const link = h('a', { href: hashOf(step) }, icon(page.icon), h('span', {}, page.label), count);
      link.addEventListener('click', (event) => {
        // The router changes the address after the page; new tabs and windows are left to the browser.
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        openMenu(false);
        controller.goTo(step);
      });
      links.set(step, { link, count });
      return h('li', {}, link);
    }),
  );
  const nav = h('nav', { class: 'pages', 'aria-label': 'Pages' }, menu, list);
  const openMenu = (open: boolean) => {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  };
  menu.addEventListener('click', () => openMenu(!nav.classList.contains('open')));

  const undo = h('span', {});
  const status = h('p', { role: 'status', 'aria-live': 'polite', 'data-testid': 'status' });
  const toast = h(
    'div',
    { class: 'status no-print' },
    status,
    undo,
    button('×', () => toast.classList.add('gone'), { css: 'icon-button', 'aria-label': 'Close message' }),
  );
  const main = h('main', { id: 'main' });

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
          h('p', { class: 'tagline' }, 'Find it, apply for it, keep track of it.'),
        ),
      ),
      nav,
    ),
    h('div', { class: 'content' }, main, footer(controller)),
    toast,
  );

  let view: View;
  let shown: Step;
  const kept = new Map<Step, { view: View; scroll: number }>();

  const build = (state: AppState): View => {
    const page = PAGES[state.step];
    if (!page.needsProfile || state.profile) return page.view(context);
    return {
      element: h(
        'section',
        { class: 'step' },
        h('h2', {}, page.label),
        emptyState(
          'Your CV comes first',
          'The profile and the search are made from it. It is read in this browser and not uploaded.',
          button('Choose your CV', () => controller.goTo('cv'), { css: 'primary' }),
        ),
      ),
      update: (next, before) => next.profile === before.profile,
    };
  };

  const rebuild = (state: AppState) => {
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.id : '';
    const open = [...main.querySelectorAll<HTMLElement>('details[data-testid]')].map(
      (d) => [d.dataset.testid, (d as HTMLDetailsElement).open] as const,
    );
    const scroll = window.scrollY;
    view = build(state);
    for (const [id, isOpen] of open) {
      const details = view.element.querySelector<HTMLDetailsElement>(`details[data-testid="${id}"]`);
      if (details && details.open !== isOpen) details.open = isOpen;
    }
    mount(main, view.element);
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
    window.scrollTo(0, scroll);
  };

  const openPage = (state: AppState) => {
    if (KEPT.includes(shown)) kept.set(shown, { view, scroll: window.scrollY });
    const before = kept.get(state.step);
    kept.delete(state.step);
    shown = state.step;
    view = before?.view ?? build(state);
    mount(main, view.element);
    // Keyboard and screen reader users start at the new page's heading.
    const heading = main.querySelector('h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
    window.scrollTo(0, before?.scroll ?? 0);
  };

  const showNav = (state: AppState) => {
    const counts: Partial<Record<Step, number>> = {
      results: state.results.length,
      saved: Object.keys(state.saved).length,
      tracker: Object.keys(state.applications).length,
    };
    for (const [step, { link, count }] of links) {
      if (step === state.step) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      count.textContent = counts[step] ? String(counts[step]) : '';
    }
    mount(
      menu,
      icon(PAGES[state.step].icon),
      h('span', {}, PAGES[state.step].label),
      h('span', { 'aria-hidden': 'true' }, '▾'),
    );
    menu.setAttribute('aria-label', `Pages, now: ${PAGES[state.step].label}`);
  };

  let hiding: ReturnType<typeof setTimeout> | undefined;
  const showStatus = ({ status: { kind, message, undo: takeBack } }: AppState) => {
    clearTimeout(hiding);
    status.textContent = message;
    mount(undo, takeBack ? button('Undo', takeBack, { css: 'link', 'data-testid': 'undo' }) : null);
    toast.className = `status no-print ${kind}${message ? '' : ' gone'}`;
    root.setAttribute('aria-busy', kind === 'busy' ? 'true' : 'false');
    if (message && kind === 'idle') hiding = setTimeout(() => toast.classList.add('gone'), MESSAGE_TIME);
  };
  const showTheme = ({ settings }: AppState) => {
    document.documentElement.dataset.theme = settings.theme;
  };

  controller.store.subscribe((state, previous) => {
    if (state.status !== previous.status) showStatus(state);
    if (state.settings !== previous.settings) showTheme(state);
    if (!state.profile && previous.profile) kept.clear();
    for (const [step, other] of kept) if (!other.view.update(state, previous)) kept.delete(step);
    if (state.step !== shown) openPage(state);
    else if (!view.update(state, previous)) rebuild(state);
    if (
      state.step !== previous.step ||
      state.results !== previous.results ||
      state.saved !== previous.saved ||
      state.applications !== previous.applications
    )
      showNav(state);
  });

  // Written texts that are not kept in the browser would be lost with the page.
  window.addEventListener('beforeunload', (event) => {
    if (hasUnkeptWork(controller.store.get())) event.preventDefault();
  });

  const state = controller.store.get();
  shown = state.step;
  view = build(state);
  mount(main, view.element);
  showNav(state);
  showStatus(state);
  showTheme(state);
}

/** Opens a choice of two short forms (.github/ISSUE_TEMPLATE). Nothing from the app is sent along. */
const FEEDBACK_URL = 'https://github.com/niranjankagri/cv-job-search-engine/issues/new/choose';

function footer(controller: Controller): HTMLElement {
  // The boards behind the server are named once it has answered.
  const boards = h('span', {});
  const show = () => {
    const names = SOURCE_INFO.filter((info) => isAvailable(info, controller.store.get().server));
    mount(
      boards,
      ...names.flatMap((info, i) => [
        h('a', { href: info.homepage, target: '_blank', rel: 'noopener' }, info.name),
        i < names.length - 1 ? ', ' : '',
      ]),
    );
  };
  show();
  controller.store.subscribe((state, before) => {
    if (state.server !== before.server) show();
  });
  return h(
    'footer',
    { class: 'no-print' },
    h('p', {}, 'Jobs from ', boards, '. Every posting links to its original page; apply there.'),
    h(
      'p',
      { 'data-testid': 'privacy' },
      'Your CV is read, and documents are written, in this browser; they are not uploaded. A search sends role and skill names to the job boards. ',
      button('Privacy and your data', () => controller.goTo('settings'), {
        css: 'link',
        'data-testid': 'privacy-link',
      }),
    ),
    h(
      'p',
      {},
      'Something wrong or missing? ',
      h(
        'a',
        { href: FEEDBACK_URL, target: '_blank', rel: 'noopener', 'data-testid': 'feedback-link' },
        'Report a problem or suggest something',
      ),
      ' (public, on GitHub: leave out personal details).',
    ),
  );
}
