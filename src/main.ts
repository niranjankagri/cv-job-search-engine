/**
 * Entry point: wires the real browser services (localStorage, fetch, the bundled sample CVs) into the controller
 * and starts the page.
 */
import { Controller } from './app/controller';
import { AppStorage, browserStore } from './app/storage';
import { fetchJson } from './jobs/http';
import { startApp } from './ui/app';
import './styles.css';

const root = document.getElementById('app');
if (root) {
  const controller = new Controller({
    storage: new AppStorage(browserStore()),
    http: fetchJson(),
    loadSample: async (name) => {
      const response = await fetch(`${import.meta.env.BASE_URL}samples/${encodeURIComponent(name)}.txt`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    },
  });
  startApp(root, controller);
}
