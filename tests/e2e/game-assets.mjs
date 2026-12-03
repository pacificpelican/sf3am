import { fileURLToPath } from 'node:url';

export const gameOrigin = 'http://sf3am.test';

export async function serveGameAssets(page) {
  // Serve the checked-in browser assets only: no PHP, cloud services, or existing saves.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== gameOrigin) return route.abort();
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    if (!/^\/(?:index\.html|(?:art|css|data|js|lib)\/(?:[\w.-]+\/)*[\w.-]+\.(?:css|js|json|png|svg|jpe?g|webp|avif))$/.test(path)) {
      return route.fulfill({ status: 404, body: 'Not found' });
    }
    return route.fulfill({ path: fileURLToPath(new URL(`../..${path}`, import.meta.url)) });
  });
}
