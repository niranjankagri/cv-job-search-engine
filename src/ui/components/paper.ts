/** A resume or letter as it will be printed. The template's look is set from the same data the file writers use. */
import type { BlockKind, TextBlock } from '../../resume/blocks';
import { TEMPLATES, type Template, type TemplateId } from '../../resume/templates';
import { h } from '../dom';

const TAG: Partial<Readonly<Record<BlockKind, 'h3' | 'h4'>>> = { title: 'h3', heading: 'h4' };

export function paper(blocks: readonly TextBlock[], templateId: TemplateId, label: string): HTMLElement {
  const template: Template = TEMPLATES[templateId];
  const nodes: HTMLElement[] = [];
  let bullets: HTMLUListElement | undefined;
  for (const { kind, text } of blocks) {
    if (kind === 'bullet') {
      if (!bullets) nodes.push((bullets = h('ul')));
      bullets.append(h('li', {}, text));
      continue;
    }
    bullets = undefined;
    nodes.push(h(TAG[kind] ?? 'p', { class: kind }, text));
  }
  const sheet = h(
    'article',
    {
      class: [
        'resume-paper',
        template.font,
        template.centered && 'centered',
        template.capitals && 'capitals',
        template.line && 'lined',
      ]
        .filter(Boolean)
        .join(' '),
      'aria-label': label,
      'data-testid': 'resume-preview',
      'data-template': templateId,
    },
    nodes,
  );
  sheet.style.setProperty('--accent', `#${template.accent}`);
  // Sizes relative to the text, so the preview can be smaller than the page.
  sheet.style.setProperty('--name-size', String(template.nameSize / template.textSize));
  sheet.style.setProperty('--heading-size', String(template.headingSize / template.textSize));
  sheet.style.setProperty('--text-size', String(template.textSize));
  return sheet;
}
