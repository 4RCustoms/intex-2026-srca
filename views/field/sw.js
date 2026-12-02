// Service worker for the field app (served at /field/sw.js, so it only
// controls /field/ pages and never touches the public site).
// __VERSION__ is replaced by a hash of the app's files when the server starts.

const VERSION = '__VERSION__';
const CACHE = `srca-field-${VERSION}`;
const SHELL = [
  '/field/',
  `/field/field.css?v=${VERSION}`,
  `/field/store.js?v=${VERSION}`,
  `/field/app.js?v=${VERSION}`,
  '/field/manifest.webmanifest',
  '/img/admin/mark-reverse.png',
  '/img/brand/icon-192.png',
];

importScripts(`/field/store.js?v=${VERSION}`);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

// Drop older versions of the app's files once this one is ready.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('srca-field-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // API calls always go to the network; the page keeps unsent reports itself.
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/field/api/')) return;

  // Opening the app: answer from the phone at once, so a weak signal never
  // leaves staff staring at a blank screen.
  // The sign-in page always comes from the network (it needs signal anyway).
  if (event.request.mode === 'navigate' && (url.pathname === '/field/' || url.pathname === '/field')) {
    event.respondWith(caches.match('/field/').then((hit) => hit || fetch(event.request)));
    return;
  }
  if (event.request.mode === 'navigate') return;
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
});

// Android Chrome wakes this up when signal returns, even if the app is
// closed, so reports send in the background.
self.addEventListener('sync', (event) => {
  if (event.tag !== 'field-sync') return;
  event.waitUntil(
    FieldStore.syncAll().then(async (result) => {
      const pages = await self.clients.matchAll();
      pages.forEach((page) => page.postMessage({ type: 'synced', result }));
      // Ask the browser to try again later if something is still waiting.
      if (result.offline) throw new Error('Still offline');
    })
  );
});
