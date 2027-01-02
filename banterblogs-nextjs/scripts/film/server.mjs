// Serves the film outside Next, for the scripts that render and compare it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HARNESS = 'scripts/film/harness.html';

/** @returns {Promise<{ url: string, close: () => Promise<void> }>} the harness page's address, and how to stop serving it */
export async function serveFilm({ port = 0 } = {}) {
  const server = await createServer({
    configFile: false,
    root: ROOT,
    // its own cache: Vitest keeps one in the default place
    cacheDir: path.join(ROOT, 'node_modules/.vite/film'),
    logLevel: 'warn',
    appType: 'mpa',
    resolve: { alias: { '@': path.join(ROOT, 'src') } },
    // the harness has its few rules inline, and none of the site's
    css: { postcss: { plugins: [] } },
    optimizeDeps: { noDiscovery: true, include: ['three'] },
    // a page being rendered must not reload because a file was saved
    server: { host: '127.0.0.1', port, hmr: false, watch: null },
  });
  await server.listen();
  const { port: actual } = server.httpServer.address();
  return { url: `http://127.0.0.1:${actual}/${HARNESS}`, close: () => server.close() };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serveFilm({ port: Number(process.argv[2] ?? 0) });
  console.log(`${url}?still=1&t=12&u=1.5`);
}
