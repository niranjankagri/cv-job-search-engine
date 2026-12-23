/** Resumes and letters as files. The PDF writer is large, so it is loaded when the first PDF is made. */
import type { TextBlock } from '../resume/blocks';
import { blocksToDocx, DOCX_MIME } from '../resume/docx-writer';
import { templateOf, type TemplateId } from '../resume/templates';
import { downloadFile, printAs } from './download';
import { h } from './dom';
import { button } from './components/forms';

export interface ExportSource {
  blocks: () => readonly TextBlock[];
  text: () => string;
  template: () => TemplateId;
  fileName: (extension: string) => string;
}

export function exportButtons({ blocks, text, template, fileName }: ExportSource): HTMLElement {
  const problem = h('p', { role: 'alert', class: 'hint' });
  const pdf = async () => {
    problem.textContent = '';
    try {
      const { blocksToPdf, PDF_MIME } = await import('../resume/pdf-writer');
      const bytes = await blocksToPdf(blocks(), templateOf(template()), fileName('pdf').replace(/\.pdf$/, ''));
      downloadFile(fileName('pdf'), PDF_MIME, bytes as BlobPart);
    } catch (error) {
      problem.textContent = error instanceof Error ? error.message : String(error);
    }
  };
  return h(
    'div',
    { class: 'no-print', 'data-testid': 'export' },
    h(
      'div',
      { class: 'actions' },
      button('Download PDF', () => void pdf(), { css: 'primary' }),
      button('Download Word (.docx)', () =>
        downloadFile(fileName('docx'), DOCX_MIME, blocksToDocx(blocks(), templateOf(template()))),
      ),
      button('Download text', () => downloadFile(fileName('txt'), 'text/plain;charset=utf-8', text())),
      button('Print (or save as PDF in the browser)', () => printAs(fileName('pdf').replace(/\.pdf$/, ''))),
    ),
    problem,
  );
}
