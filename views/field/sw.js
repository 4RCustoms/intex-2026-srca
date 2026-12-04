// Service worker for the field app (served at /field/sw.js, so it only
// controls /field/ pages and never touches the public site).
// __VERSION__ is replaced by a hash of the app's files when the server starts.

const VERSION = '__VERSION__';
const CACHE = `srca-field-${VERSION}`;
// Everything the app needs to open with no signal. Keep this list short:
// a phone on a slow connection downloads all of it on the first visit.
// Why ?v=: a changed file gets a new address, so an old copy is never served for it.
const SHELL = [
  '/field/',
  `/field/field.css?v=${VERSION}`,
  `/field/store.js?v=${VERSION}`,
  `/field/app.js?v=${VERSION}`,
  '/field/manifest.webmanifest',
  // The browser tab icon, and the white mark shown in the top bar.
  '/img/brand/icon-64.png',
  '/img/brand/mark-white-96.png',
];

// The store code the page uses, loaded here so the background sync below can
// read the unsent reports.
importScripts(`/field/store.js?v=${VERSION}`);

// Save the app's files on the phone. skipWaiting: the new version takes over
// at once instead of waiting for every open tab to close.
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
  // Other files: the saved copy first, the network if there is none. Safe
  // because a changed file has a new address.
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
      if (!result.offline && !result.server) return;
      // Why: the browser only retries a few times. On its last try, ask
      // again, so a long stretch with no signal does not end the retries.
      if (event.lastChance) await self.registration.sync.register('field-sync').catch(() => {});
      // Failing tells the browser to try again later.
      throw new Error('Not everything was sent');
    })
  );
});
