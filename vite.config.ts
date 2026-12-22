import { defineConfig, type Plugin } from 'vite';

// The page's Content-Security-Policy allows styles from files only. The dev server injects CSS as <style> tags,
// so only there inline styles are allowed; the production build keeps the strict policy.
const devCsp: Plugin = {
  name: 'dev-csp',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"),
};

// Relative base: the same build works at https://<user>.github.io/cv-job-search-engine/ and on localhost.
export default defineConfig({
  base: './',
  plugins: [devCsp],
  build: { target: 'es2023', sourcemap: true },
  server: { port: 5173, strictPort: true },
});
