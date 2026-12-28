/** Only an outage and a bot check get special treatment in the weekly live test; every other failure must stay one. */
import { describe, expect, it, vi } from 'vitest';
import { BotCheckError, liveTest, patientFetch } from '../live/ask-board';

const URL_OF_BOARD = 'https://board.example/api';
const botCheck = () => new Response('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } });

/** A board that gives these answers one after the other, the last one again and again. */
const answering = (...answers: (() => Response)[]) => {
  let n = 0;
  return vi.fn<typeof fetch>(() => Promise.resolve(answers[Math.min(n++, answers.length - 1)]!()));
};
const status = (code: number) => () => Response.json({}, { status: code });

describe('patientFetch', () => {
  it('asks again after a short outage', async () => {
    const ask = answering(status(503), status(502), status(200));
    const pause = vi.fn(() => Promise.resolve());
    expect((await patientFetch(ask, pause)(URL_OF_BOARD)).status).toBe(200);
    expect(pause.mock.calls).toEqual([[5_000], [10_000]]);
  });

  it('gives up after three tries and returns the outage', async () => {
    const ask = answering(status(503));
    expect((await patientFetch(ask, () => Promise.resolve())(URL_OF_BOARD)).status).toBe(503);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it.each([400, 403, 404, 429, 500])('returns HTTP %i at once', async (code) => {
    const ask = answering(status(code));
    expect((await patientFetch(ask)(URL_OF_BOARD)).status).toBe(code);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('names a bot check', async () => {
    await expect(patientFetch(answering(botCheck))(URL_OF_BOARD)).rejects.toThrow(/board\.example shows a bot check/);
  });
});

describe('liveTest', () => {
  const run = async (answer: () => Response, onGitHub: boolean) => {
    const skip = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const test = liveTest(
      async (ask) => {
        expect((await ask(URL_OF_BOARD)).status).toBe(200);
      },
      onGitHub,
      patientFetch(answering(answer), () => Promise.resolve()),
    );
    try {
      await test({ skip: skip as never });
      const warnings = warn.mock.calls.filter(([text]) => /^::warning /m.test(String(text)));
      return { skipped: skip.mock.calls.length, warned: warnings.length };
    } finally {
      warn.mockRestore();
    }
  };

  it('skips with a warning when GitHub gets a bot check', async () => {
    await expect(run(botCheck, true)).resolves.toEqual({ skipped: 1, warned: 1 });
  });

  it('fails for a bot check on a normal connection', async () => {
    await expect(run(botCheck, false)).rejects.toBeInstanceOf(BotCheckError);
  });

  it.each([403, 500, 503])('fails for HTTP %i on GitHub', async (code) => {
    await expect(run(status(code), true)).rejects.toThrow(new RegExp(`${code} to be 200`));
  });

  it('passes for a good answer', async () => {
    await expect(run(status(200), true)).resolves.toEqual({ skipped: 0, warned: 0 });
  });
});
