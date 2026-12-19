import { createHash } from 'node:crypto'

export function fieldPwa() {
  return {
    name: 'field-pwa',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = ['/', '/index.html', '/manifest.webmanifest', '/field-icon.svg', ...Object.keys(bundle).map(k => '/' + k)]
      const version = createHash('sha256').update(files.join('|')).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE = 'krishora-shell-${version}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('krishora-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')));
  } else if (FILES.includes(u.pathname)) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
  }
});
` })
    }
  }
}
