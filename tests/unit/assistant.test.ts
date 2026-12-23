import { describe, expect, it, vi } from 'vitest';
import { askAssistant, BrowserAssistant, inventions, type TextAssistant } from '../../src/ai/assistant';

const answering = (text: string | Error): TextAssistant => ({
  name: 'test',
  privacy: '',
  isAvailable: async () => true,
  complete: async () => {
    if (text instanceof Error) throw text;
    return text;
  },
});

describe('optional language model', () => {
  it('without one the caller keeps its text and gets a reason', async () => {
    expect(await askAssistant(undefined, 'improve-resume', 'x')).toMatchObject({ ok: false });
    const off = { ...answering('x'), isAvailable: async () => false };
    expect(await askAssistant(off, 'improve-resume', 'x')).toMatchObject({
      ok: false,
      reason: expect.stringContaining('Everything else works without it'),
    });
    expect(await askAssistant(answering(new Error('crash')), 'improve-letter', 'x')).toMatchObject({ ok: false });
    expect(await askAssistant(answering('  '), 'improve-letter', 'x')).toMatchObject({ ok: false });
  });

  it('a rewritten text with a new skill or number is refused', async () => {
    const before = '- Built tests in Java for 3 apps';
    expect(inventions(before, '- Built Java tests for 3 apps')).toEqual([]);
    expect(inventions(before, '- Built Java and Python tests for 30 apps')).toEqual(['Python', '30']);
    const refused = await askAssistant(answering('- Built Selenium tests for 3 apps'), 'improve-resume', before);
    expect(refused).toMatchObject({ ok: false, reason: expect.stringContaining('Selenium') });
    const used = await askAssistant(answering('```\n- Developed Java tests for 3 apps\n```'), 'improve-resume', before);
    expect(used).toEqual({ ok: true, text: '- Developed Java tests for 3 apps' });
  });

  it('a summary may use other words than the input', async () => {
    expect(await askAssistant(answering('Needs Python'), 'analyse-job', 'x')).toEqual({
      ok: true,
      text: 'Needs Python',
    });
  });

  it('uses the browser\u2019s model only when it is there and ready, and frees it', async () => {
    const destroy = vi.fn();
    const api = {
      availability: vi.fn(async () => 'available'),
      create: vi.fn(async () => ({ prompt: async (input: string) => `>${input}`, destroy })),
    };
    const assistant = new BrowserAssistant(api);
    expect(await assistant.isAvailable()).toBe(true);
    expect(await assistant.complete('analyse-job', 'text')).toBe('>text');
    expect(destroy).toHaveBeenCalled();
    // Would first download gigabytes: not without the user asking for it.
    api.availability.mockResolvedValue('downloadable');
    expect(await assistant.isAvailable()).toBe(false);
    const none = new BrowserAssistant(undefined);
    expect(await none.isAvailable()).toBe(false);
    await expect(none.complete('analyse-job', 'text')).rejects.toThrow('No built-in language model');
  });
});
