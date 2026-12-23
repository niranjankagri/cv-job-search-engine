/**
 * Entry point: wires the real browser services (storage, database, fetch, the bundled sample CVs, the browser's own
 * language model) into the controller and starts the page.
 */
import { BrowserAssistant } from './ai/assistant';
import { Controller } from './app/controller';
import type { StoredDocument } from './app/documents';
import { AppStorage, browserStore } from './app/storage';
import { tableCache, type CacheEntry } from './jobs/cache';
import { fetchJson } from './jobs/http';
import { DatabaseTable, openDatabase } from './storage/indexed-db';
import { startApp } from './ui/app';
import { startRouter } from './ui/router';
import './styles/index.css';

async function start(root: HTMLElement): Promise<void> {
  const database = await openDatabase();
  const controller = new Controller({
    storage: new AppStorage(browserStore()),
    http: fetchJson(),
    ...(database
      ? {
          cache: tableCache(new DatabaseTable<CacheEntry>(database, 'responses')),
          documents: new DatabaseTable<StoredDocument>(database, 'documents'),
        }
      : {}),
    assistant: new BrowserAssistant(),
    loadSample: async (name) => {
      const response = await fetch(`${import.meta.env.BASE_URL}samples/${encodeURIComponent(name)}.txt`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    },
  });
  startRouter(controller);
  startApp(root, controller);
  await controller.restore();
}

const root = document.getElementById('app');
if (root) void start(root);
