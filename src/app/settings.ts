/** Choices of the user that are not about the search itself. Every default is the careful one. */
import { DEFAULT_LIMITS, type ScoreLimits } from '../match/limits';
import { STRENGTHS, type Strength } from '../recommend/preferences';
import { DEFAULT_WEIGHTS, type Weights } from '../match/scorer';

export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  readonly theme: Theme;
  /** Remember the profile, saved jobs and applications in this browser. */
  readonly remember: boolean;
  /** Also keep the CV's text, resumes and cover letters. Off until the user switches it on. */
  readonly keepDocuments: boolean;
  /** Logos come from the job boards' servers. */
  readonly showLogos: boolean;
  readonly compactCards: boolean;
  /** Offer wording from the browser's own language model, where it has one. */
  readonly useAssistant: boolean;
  /** Offer wording from the language model on the app's server. The text in question is then sent there. */
  readonly useServerAssistant: boolean;
  /** Let saved, dismissed and applied jobs and feedback change the order of the results. Off until switched on. */
  readonly learnPreferences: boolean;
  readonly preferenceStrength: Strength;
  readonly weights: Weights;
  /** Highest scores for serious mismatches. */
  readonly limits: ScoreLimits;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  remember: true,
  keepDocuments: false,
  showLogos: true,
  compactCards: false,
  useAssistant: false,
  useServerAssistant: false,
  learnPreferences: false,
  preferenceStrength: 'normal',
  weights: DEFAULT_WEIGHTS,
  limits: DEFAULT_LIMITS,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Known names with a number from 0 to 100; anything odd falls back to its default. */
function readNumbers<T extends Readonly<Record<string, number>>>(value: unknown, defaults: T): Record<keyof T, number> {
  const stored = isObject(value) ? value : {};
  return Object.fromEntries(
    Object.entries(defaults).map(([name, normal]) => {
      const number = stored[name];
      return [name, typeof number === 'number' && number >= 0 && number <= 100 ? number : normal];
    }),
  ) as Record<keyof T, number>;
}

/** The usual weights of earlier versions: whoever still has exactly these never chose them. */
const EARLIER_WEIGHTS = { skills: 45, title: 25, level: 10, place: 10, age: 5, background: 5, salary: 5 };

function readWeights(value: unknown): Weights {
  const untouched =
    isObject(value) &&
    !('duties' in value) &&
    Object.entries(EARLIER_WEIGHTS).every(([name, weight]) => value[name] === weight);
  return readNumbers(untouched ? undefined : value, DEFAULT_WEIGHTS);
}

/** Stored or imported settings, each value checked on its own; anything odd falls back to its default. */
export function readSettings(value: unknown): Settings {
  if (!isObject(value)) return DEFAULT_SETTINGS;
  type Flag =
    | 'learnPreferences'
    | 'remember'
    | 'keepDocuments'
    | 'showLogos'
    | 'compactCards'
    | 'useAssistant'
    | 'useServerAssistant';
  const flag = (key: Flag) => (typeof value[key] === 'boolean' ? value[key] : DEFAULT_SETTINGS[key]);
  return {
    theme: value.theme === 'light' || value.theme === 'dark' ? value.theme : 'system',
    remember: flag('remember'),
    keepDocuments: flag('keepDocuments'),
    showLogos: flag('showLogos'),
    compactCards: flag('compactCards'),
    useAssistant: flag('useAssistant'),
    useServerAssistant: flag('useServerAssistant'),
    learnPreferences: flag('learnPreferences'),
    preferenceStrength:
      typeof value.preferenceStrength === 'string' && value.preferenceStrength in STRENGTHS
        ? (value.preferenceStrength as Strength)
        : DEFAULT_SETTINGS.preferenceStrength,
    weights: readWeights(value.weights),
    limits: readNumbers(value.limits, DEFAULT_LIMITS),
  };
}
