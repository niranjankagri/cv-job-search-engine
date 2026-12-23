/** What every page of the app is, for the frame that shows it (ui/app.ts). */
import type { Controller } from '../app/controller';
import type { AppState } from '../app/store';

export interface View {
  readonly element: HTMLElement;
  /** A change of the state while the page is shown. False: the frame builds the page again. */
  update(state: AppState, previous: AppState): boolean;
}

export interface ViewContext {
  readonly controller: Controller;
  readonly now: () => Date;
}

export type ViewFactory = (context: ViewContext) => View;

/** Did any of these parts of the state change? */
export const changed = (state: AppState, previous: AppState, ...parts: (keyof AppState)[]): boolean =>
  parts.some((part) => state[part] !== previous[part]);
