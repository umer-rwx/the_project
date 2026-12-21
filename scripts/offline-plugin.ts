import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** Runs in the browser; FILES and VERSION are filled in at build time. */
const WORKER = `
const CACHE = 'semantic-notes-VERSION';
const FILES = FILE_LIST;

self.addEventListener('install', (event) => {
  // Files in assets/ have a hash in their name; the rest must be revalidated.
  const requests = FILES.map((file) =>
    new Request(file, { cache: file.startsWith('assets/') ? 'default' : 'no-cache' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

// A new version waits until every tab of the old one is closed, so a running
// page never loses the files it still needs.
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('semantic-notes-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = request.mode === 'navigate' ? './' : request;
    // Every file is the same for every request, but many hosts send Vary: Origin.
    return (await cache.match(key, { ignoreVary: true })) ?? fetch(request);
  })());
});
`;

/** Writes dist/sw.js, which stores the whole build so the app works offline. */
export function offline(): Plugin {
  let outDir = '';
  return {
    name: 'offline',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(outDir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
        .filter((file) => file !== 'sw.js' && file !== '_redirects')
        .sort();
      const hash = createHash('sha256');
      for (const file of files) hash.update(file).update(readFileSync(path.join(outDir, file)));
      // Hosts redirect /index.html to /, and a redirected response cannot
      // answer a navigation, so the page is stored under its folder URL.
      const list = files.map((file) => (file === 'index.html' ? './' : file));
      writeFileSync(path.join(outDir, 'sw.js'), WORKER.trimStart()
        .replace('VERSION', hash.digest('hex').slice(0, 12))
        .replace('FILE_LIST', () => JSON.stringify(list, null, 2)));
    },
  };
}
