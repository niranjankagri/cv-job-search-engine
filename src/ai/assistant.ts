/**
 * Optional help with wording from a language model. The app works fully without it.
 *
 * Two providers: the model that some browsers bring along (Chrome's built-in "LanguageModel"), which runs on the user's
 * own computer, and the one on the app's server, where the app has one. That one gets the text in question, so it has its
 * own switch, says so, and needs an access code. The key of the service stays on the server.
 */
import { skillWordings } from '../resume/requirement';

export interface TextAssistant {
  readonly name: string;
  /** Said to the user before the first use. */
  readonly privacy: string;
  isAvailable(): Promise<boolean>;
  complete(task: AssistantTask, input: string, signal?: AbortSignal): Promise<string>;
}

export const ASSISTANT_TASKS = {
  'improve-resume':
    'Improve the wording of this part of a resume. Keep every fact, number, name and date. Add nothing. Keep one item per line and keep a leading "- ". Answer with the text only.',
  'improve-letter':
    'Improve the wording of this cover letter. Keep every fact, number, name and date. Add nothing. Answer with the letter only.',
  'analyse-job':
    'Summarise this job posting in five short bullet points: main tasks, must-have skills, nice-to-have skills, place and conditions, anything unusual. Use only what it says.',
  'compare-role':
    'Compare the profile with the job posting. In five short bullet points say where the work itself is similar, even if the words differ, and where it is not. Use only what is given.',
  'skill-advice':
    'These skills are asked for but missing in the profile. For each, say in one line what it is and what in the profile makes it easier to learn. Use only what is given.',
  'interview-questions':
    'Write eight interview questions for this job posting. Do not write answers. One question per line.',
} as const;
/** Characters of the user's text per request. */
export const MAX_INPUT = 12_000;
export type AssistantTask = keyof typeof ASSISTANT_TASKS;

/** Tasks whose answer replaces the user's text: it may not contain anything the text did not say. */
const REWRITES: readonly AssistantTask[] = ['improve-resume', 'improve-letter'];

export type AssistantResult =
  | { readonly ok: true; readonly text: string }
  /** The caller keeps what it had; `reason` is for the user. */
  | { readonly ok: false; readonly reason: string };

/** A failure with an explanation for the user. */
export class AssistantError extends Error {}

const numbers = (text: string): Set<string> => new Set(text.match(/\d+(?:[.,]\d+)*/g) ?? []);

/** New skills or numbers in a rewritten text: models like to add them, and a resume must not claim them. */
export function inventions(before: string, after: string): string[] {
  const known = skillWordings(before);
  const had = numbers(before);
  return [
    ...[...skillWordings(after)].filter(([name]) => !known.has(name)).map(([name, words]) => words[0] ?? name),
    ...[...numbers(after)].filter((number) => !had.has(number)),
  ];
}

export async function askAssistant(
  assistant: TextAssistant | undefined,
  task: AssistantTask,
  input: string,
  signal?: AbortSignal,
): Promise<AssistantResult> {
  const unavailable = {
    ok: false,
    reason: 'No language model is ready. Everything else works without it.',
  } as const;
  if (!assistant) return unavailable;
  try {
    if (!(await assistant.isAvailable())) return unavailable;
    const answer = (await assistant.complete(task, input.slice(0, MAX_INPUT), signal)).trim();
    const text = answer.replace(/^```\w*\n?|\n?```$/g, '').trim();
    if (!text) return { ok: false, reason: 'The language model gave no answer. Your text is unchanged.' };
    const added = REWRITES.includes(task) ? inventions(input, text) : [];
    if (added.length > 0) {
      return {
        ok: false,
        reason: `The suggestion added things your text does not say (${added.slice(0, 4).join(', ')}), so it was not used.`,
      };
    }
    return { ok: true, text };
  } catch (error) {
    const why = error instanceof AssistantError ? error.message : 'The language model did not answer.';
    return { ok: false, reason: `${why} Your text is unchanged.` };
  }
}

/** The part of Chrome's built-in Prompt API that is used here. */
interface LanguageModelSession {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy?(): void;
}
interface LanguageModelApi {
  availability(): Promise<string>;
  create(options: {
    initialPrompts: { role: 'system'; content: string }[];
    signal?: AbortSignal;
  }): Promise<LanguageModelSession>;
}

export class BrowserAssistant implements TextAssistant {
  readonly name = 'Built-in language model';
  readonly privacy = 'It runs inside your browser, on your computer. Your texts are not sent anywhere.';

  constructor(private readonly api = (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel) {}

  /** A model that still has to be downloaded (gigabytes) counts as not available: that is the user's decision. */
  async isAvailable(): Promise<boolean> {
    return (await this.api?.availability().catch(() => 'unavailable')) === 'available';
  }

  async complete(task: AssistantTask, input: string, signal?: AbortSignal): Promise<string> {
    if (!this.api) throw new Error('No built-in language model');
    const options = signal ? { signal } : {};
    const session = await this.api.create({
      initialPrompts: [{ role: 'system', content: ASSISTANT_TASKS[task] }],
      ...options,
    });
    try {
      return await session.prompt(input, options);
    } finally {
      session.destroy?.();
    }
  }
}

/** The language model on the app's server (server/assistant.ts). */
export class ServerAssistant implements TextAssistant {
  readonly name = 'Language model on the server';
  readonly privacy =
    'The text you ask about is sent to this app\u2019s server and from there to Anthropic, which runs the model. The server does not store it.';

  constructor(
    private readonly server: string,
    private readonly accessCode: () => string,
    private readonly fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {}

  async isAvailable(): Promise<boolean> {
    return this.accessCode() !== '';
  }

  async complete(task: AssistantTask, input: string, signal?: AbortSignal): Promise<string> {
    const timeout = AbortSignal.timeout(90_000);
    const response = await this.fetchImpl(`${new URL('api/assistant', this.server)}`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': this.accessCode() },
      body: JSON.stringify({ task, input }),
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
    const answer = (await response.json().catch(() => ({}))) as { text?: unknown; error?: unknown };
    if (response.ok && typeof answer.text === 'string') return answer.text;
    throw new AssistantError(typeof answer.error === 'string' ? answer.error : 'The server did not answer.');
  }
}
