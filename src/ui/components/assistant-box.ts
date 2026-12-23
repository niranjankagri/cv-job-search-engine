/** A button that asks the browser's own language model. Not on the page at all unless the user switched it on. */
import type { AssistantTask } from '../../ai/assistant';
import type { Controller } from '../../app/controller';
import { h, mount } from '../dom';
import { button } from './forms';

export function assistantBox(
  controller: Controller,
  task: AssistantTask,
  label: string,
  input: () => string,
  /** Offered for a text that can replace the user's own. */
  onUse?: (text: string) => void,
): HTMLElement | null {
  if (!controller.store.get().assistantReady) return null;
  const answer = h('div', { role: 'status' });
  const ask = button(label, async () => {
    ask.disabled = true;
    mount(answer, h('p', { class: 'hint' }, 'The language model is working ...'));
    const result = await controller.ask(task, input());
    ask.disabled = false;
    mount(
      answer,
      h('p', { class: result.ok ? 'description' : 'notice' }, result.ok ? result.text : result.reason),
      result.ok ? h('p', { class: 'hint' }, 'Written by a language model: check it before you rely on it.') : null,
      result.ok && onUse ? button('Use this text', () => onUse(result.text)) : null,
    );
  });
  return h('div', { class: 'assistant no-print', 'data-testid': `assistant-${task}` }, ask, answer);
}
