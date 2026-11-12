// Optional: lets `npx vite` serve the game in "static mode" (no PHP).
// Browsers resolve `three` through the importmap in index.html; Vite ignores import maps, so alias it here.
import { fileURLToPath } from 'node:url';

export default {
  resolve: { alias: { three: fileURLToPath(new URL('./lib/three.module.js', import.meta.url)) } },
  server: { port: 5173 },
};
