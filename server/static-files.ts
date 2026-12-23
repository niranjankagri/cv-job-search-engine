/**
 * The built page (dist/), read once at the start. Only what was found then can be asked for, so no address can lead to
 * another file on the server.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
};

export interface StaticFile {
  readonly type: string;
  readonly plain: Buffer;
  readonly gzip: Buffer;
  /** Files in assets/ have a content hash in their name: they never change. */
  readonly forever: boolean;
}

/** Tells the page that it has a server (see src/main.ts). */
export const withServer = (html: string): string =>
  html.replace('<title>', '<meta name="app-server" content="./" />\n    <title>');

export function loadFiles(folder: string): ReadonlyMap<string, StaticFile> {
  const files = new Map<string, StaticFile>();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = file.slice(folder.length).replaceAll('\\', '/').replace(/^\/*/, '/');
    const content = readFileSync(file);
    const plain = path === '/index.html' ? Buffer.from(withServer(content.toString('utf8'))) : content;
    files.set(path, {
      type: TYPES[extname(entry.name)] ?? 'application/octet-stream',
      plain,
      gzip: gzipSync(plain),
      forever: path.startsWith('/assets/'),
    });
  }
  const start = files.get('/index.html');
  if (!start) throw new Error(`No index.html in ${folder}: run "npm run build" first.`);
  return files.set('/', start);
}
