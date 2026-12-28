/**
 * How the weekly live test asks a board. Two answers say nothing about the board's API and are told apart from a real
 * failure: a short outage (asked again after a pause) and a bot check for GitHub's servers (skipped, with a warning).
 */
import type { TestContext } from 'vitest';

/** Answers of a server that is overloaded or restarting. */
const OUTAGE = new Set([502, 503, 504]);
const PAUSES_MS = [5_000, 10_000];

/** The board shows this machine a page that only a person in a browser can pass. */
export class BotCheckError extends Error {
  constructor(url: string) {
    super(`${new URL(url).host} shows a bot check to this machine; its API cannot be judged from here`);
    this.name = 'BotCheckError';
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** fetch() that waits out a short outage. Any other answer is returned as it is, also a plain 403 or 500. */
export function patientFetch(ask: typeof fetch = fetch, pause: (ms: number) => Promise<void> = sleep): typeof fetch {
  return async (input, init) => {
    let response = await ask(input, init);
    for (const ms of PAUSES_MS) {
      if (!OUTAGE.has(response.status)) break;
      await pause(ms);
      response = await ask(input, init);
    }
    // Cloudflare marks its bot check with this header; a board that refuses the call itself does not send it
    if (response.headers.get('cf-mitigated') === 'challenge') {
      throw new BotCheckError(input instanceof Request ? input.url : String(input));
    }
    return response;
  };
}

/**
 * A live test. On GitHub a bot check skips it, because boards distrust the addresses of data centres. Everywhere else it
 * fails: on a normal connection it means that visitors of the page are locked out too.
 */
export function liveTest(
  run: (ask: typeof fetch) => Promise<void>,
  onGitHub = process.env.GITHUB_ACTIONS === 'true',
  ask = patientFetch(),
): (context: Pick<TestContext, 'skip'>) => Promise<void> {
  return async (context) => {
    try {
      await run(ask);
    } catch (error) {
      if (!(error instanceof BotCheckError) || !onGitHub) throw error;
      // On a line of its own: Vitest puts colour codes before the text, and GitHub only reads a command at a line's start
      console.warn(`\n::warning title=Board not checked::${error.message}`);
      context.skip(error.message);
    }
  };
}
