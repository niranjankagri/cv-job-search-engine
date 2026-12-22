/**
 * Text of a PDF with pdf.js, loaded only when a PDF is opened (it is the largest part of the app).
 *
 * pdf.js gives positioned text pieces, not lines. Pieces are grouped into lines by their vertical position, and a
 * line break is made when the position jumps, so headings and bullet lines survive as separate lines (the section
 * splitter needs them).
 */
interface TextPiece {
  readonly str: string;
  readonly transform: readonly number[];
  readonly hasEOL?: boolean;
}

export function piecesToLines(pieces: readonly TextPiece[]): string {
  const lines: string[] = [];
  let current = '';
  let lastY: number | undefined;
  for (const piece of pieces) {
    const y = piece.transform[5] ?? 0;
    if (lastY !== undefined && Math.abs(y - lastY) > 2 && current.trim()) {
      lines.push(current.trim());
      current = '';
    }
    current += piece.str;
    lastY = y;
    if (piece.hasEOL) {
      lines.push(current.trim());
      current = '';
      lastY = undefined;
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines.filter((line) => line.length > 0).join('\n');
}

export async function pdfToText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const document = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i);
      const content = await page.getTextContent();
      pages.push(piecesToLines(content.items.flatMap((item) => ('str' in item ? [item] : []))));
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}
