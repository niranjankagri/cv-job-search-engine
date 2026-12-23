/** Keeps the address in step with the page (#/tracker), so Back, reload and bookmarks work. */
import type { Controller } from '../app/controller';
import { STEPS, type Step } from '../app/store';

const ADDRESS: Readonly<Record<Step, string>> = {
  dashboard: 'dashboard',
  cv: 'start',
  profile: 'profile',
  results: 'jobs',
  saved: 'saved',
  tracker: 'applications',
  resume: 'resume',
  letter: 'letter',
  interview: 'interview',
  settings: 'settings',
};

export const hashOf = (step: Step): string => `#/${ADDRESS[step]}`;
export const stepOf = (hash: string): Step | undefined => STEPS.find((step) => hashOf(step) === hash);

export function startRouter(controller: Controller, page: Window = window): void {
  const asked = stepOf(page.location.hash);
  if (asked) controller.goTo(asked);
  page.history.replaceState(null, '', hashOf(controller.store.get().step));
  controller.store.subscribe((state, previous) => {
    if (state.step !== previous.step && stepOf(page.location.hash) !== state.step) {
      page.history.pushState(null, '', hashOf(state.step));
    }
  });
  page.addEventListener('popstate', () => {
    const step = stepOf(page.location.hash);
    if (step && step !== controller.store.get().step) controller.goTo(step);
  });
}
