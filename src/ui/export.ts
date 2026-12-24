/** Resumes and letters as files. The PDF writer is large, so it is loaded when the first PDF is made. */
import type { TextBlock } from '../resume/blocks';
import { blocksToDocx, DOCX_MIME } from '../resume/docx-writer';
import { templateOf, type TemplateId } from '../resume/templates';
import { downloadFile, printAs } from './download';
import { h } from './dom';
import type { FontLoader } from '../resume/fonts';
import { button } from './components/forms';

const loadFont: FontLoader = async (file) => {
  const response = await fetch(`${import.meta.env.BASE_URL}fonts/${file}.ttf`);
  if (!response.ok) throw new Error('The font for these letters could not be loaded. Try again, or use Word or print.');
  return new Uint8Array(await response.arrayBuffer());
};

export async function downloadPdf(name: string, blocks: readonly TextBlock[], template?: TemplateId): Promise<void> {
  const { blocksToPdf, PDF_MIME } = await import('../resume/pdf-writer');
  const bytes = await blocksToPdf(blocks, templateOf(template), name.replace(/\.pdf$/, ''), loadFont);
  downloadFile(name, PDF_MIME, bytes as BlobPart);
}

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
      await downloadPdf(fileName('pdf'), blocks(), template());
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
