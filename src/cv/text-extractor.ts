/**
 * File -> text, by file type (a small strategy table: one reader per extension).
 * Everything happens in the browser: the file is never uploaded.
 */
import { docxToText } from './docx';

export type Reader = (bytes: Uint8Array) => Promise<string>;

export class UnsupportedFileError extends Error {
  constructor(name: string) {
    super(`"${name}" is not a PDF, Word (.docx) or text file`);
    this.name = 'UnsupportedFileError';
  }
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const text: Reader = async (bytes) => new TextDecoder().decode(bytes);

const READERS: Readonly<Record<string, Reader>> = {
  pdf: async (bytes) => (await import('./pdf')).pdfToText(bytes),
  docx: docxToText,
  txt: text,
  md: text,
  text: text,
};

export function readerFor(fileName: string): Reader {
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  const reader = READERS[extension];
  if (!reader) throw new UnsupportedFileError(fileName);
  return reader;
}

export async function extractText(file: {
  name: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`"${file.name}" is larger than 10 MB`);
  const reader = readerFor(file.name);
  const result = (await reader(new Uint8Array(await file.arrayBuffer()))).trim();
  if (result.length < 30) {
    throw new Error(`No text found in "${file.name}". A scanned PDF is an image: paste the CV text instead.`);
  }
  return result;
}
