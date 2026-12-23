import { defineConfig, type Plugin } from 'vite';

// The page's Content-Security-Policy allows styles from files only. The dev server injects CSS as <style> tags,
// so only there inline styles are allowed; the production build keeps the strict policy.
const devCsp: Plugin = {
  name: 'dev-csp',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"),
};

// The page on GitHub Pages can use the app's server elsewhere: SERVER_URL=https://... npm run build
const serverUrl = process.env.SERVER_URL?.trim();
const withServer: Plugin = {
  name: 'app-server',
  transformIndexHtml(html) {
    if (!serverUrl) return html;
    const { origin, protocol } = new URL(serverUrl);
    if (protocol !== 'https:') throw new Error('SERVER_URL must start with https://');
    return html
      .replace("connect-src 'self'", `connect-src 'self' ${origin}`)
      .replace('<title>', `<meta name="app-server" content="${origin}/" />\n    <title>`);
  },
};

// Relative base: the same build works at https://<user>.github.io/cv-job-search-engine/ and on localhost.
export default defineConfig(({ isSsrBuild }) => ({
  base: './',
  plugins: [devCsp, withServer],
  build: { target: 'es2023', sourcemap: true, copyPublicDir: !isSsrBuild },
  server: { port: 5173, strictPort: true },
}));
