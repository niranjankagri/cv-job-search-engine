/** Starts the server: node dist-server/main.js (after "npm run build" and "npm run build:server"). */
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fetchJson } from '../src/jobs/http';
import { retryingClient } from '../src/jobs/retry';
import { createApp } from './app';
import { claude } from './assistant';
import { readConfig } from './config';
import { loadFiles } from './static-files';

const config = readConfig(process.env);

/** Names itself, and follows no redirect: the relays decide which hosts are asked. */
const outgoing: typeof fetch = (url, init) =>
  fetch(url, {
    ...init,
    redirect: 'error',
    headers: { ...(init?.headers as Record<string, string>), 'User-Agent': 'cv-job-search/2.1' },
  });

const server = createServer(
  createApp({
    config,
    files: loadFiles(resolve('dist')),
    http: retryingClient(fetchJson(10_000, outgoing)),
    ...(config.assistant ? { complete: claude(config.assistant) } : {}),
  }),
);
server.requestTimeout = 30_000;
server.listen(config.port, () => {
  const offers = [config.adzuna ? 'Adzuna' : '', config.assistant ? `language model ${config.assistant.model}` : ''];
  console.warn(`Listening on port ${config.port}. Keys for: ${offers.filter(Boolean).join(', ') || 'none'}.`);
});
// The host stops the old version with SIGTERM when a new one is ready.
process.on('SIGTERM', () => server.close(() => process.exit(0)));
