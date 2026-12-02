// Reports and photos saved on the phone, and sending them to the server.
// Loaded by the page and by the service worker, so sending works from either
// (the service worker sends in the background when signal returns).
//
// A report is sent first, then its photos one by one. The server ignores
// anything it already has (the IDs are made here), so sending again after a
// dropped connection is always safe.

(function (scope) {
  const DB_NAME = 'srca-field';
  let dbPromise = null;

  // Opens the phone's database (IndexedDB 'srca-field') once and reuses it. Three stores:
  // entries (reports), photos (with an entry_id index) and meta (project list, last sync).
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('entries', { keyPath: 'entry_id' });
        db.createObjectStore('photos', { keyPath: 'photo_id' }).createIndex('entry_id', 'entry_id');
        db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  // Runs fn(store, ...) in one transaction and resolves when it is written.
  async function tx(names, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(names, mode);
      let result;
      Promise.resolve(fn(...[].concat(names).map((n) => t.objectStore(n)))).then((r) => { result = r; }, reject);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  // Turns an IndexedDB request into a promise, so the code above can use await.
  const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

  const store = {
    allEntries: () => tx('entries', 'readonly', (s) => req(s.getAll())),
    getEntry: (id) => tx('entries', 'readonly', (s) => req(s.get(id))),
    photosFor: (id) => tx('photos', 'readonly', (s) => req(s.index('entry_id').getAll(id))),
    getMeta: (key) => tx('meta', 'readonly', (s) => req(s.get(key))).then((r) => (r ? r.value : undefined)),
    setMeta: (key, value) => tx('meta', 'readwrite', (s) => { s.put({ key, value }); }),

    // Saves a report and its photos together, so a report is never kept
    // without the photos staff attached to it.
    saveEntry(entry, photos, removedPhotoIds) {
      return tx(['entries', 'photos'], 'readwrite', (entries, photoStore) => {
        entries.put(entry);
        photos.forEach((p) => photoStore.put(p));
        (removedPhotoIds || []).forEach((id) => photoStore.delete(id));
      });
    },

    deleteEntry(id) {
      return tx(['entries', 'photos'], 'readwrite', async (entries, photoStore) => {
        const keys = await req(photoStore.index('entry_id').getAllKeys(id));
        keys.forEach((k) => photoStore.delete(k));
        entries.delete(id);
      });
    },
  };

  // Saves one record (a report or a photo) in its own transaction.
  async function put(name, value) {
    return tx(name, 'readwrite', (s) => { s.put(value); });
  }

  // Sends one report's figures to POST /field/api/entries (routes/field/index.js). The
  // field-session cookie goes along (credentials: same-origin); the server sets
  // recorded_by from it and marks the report 'pending' for the Review Queue.
  async function sendEntry(entry) {
    return fetch('/field/api/entries', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry.data),
    });
  }

  // Sends one photo as the raw JPEG body to PUT /field/api/photos/:id, with its consent
  // details in the address. The server checks and re-encodes it before storing it.
  async function sendPhoto(photo) {
    const q = new URLSearchParams({
      entry_id: photo.entry_id,
      shows_people: photo.shows_people ? '1' : '0',
      consent_by: photo.consent_by || '',
      children: photo.children ? '1' : '0',
      guardian: photo.guardian || '',
    });
    return fetch(`/field/api/photos/${photo.photo_id}?${q}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'image/jpeg' },
      body: photo.blob,
    });
  }

  // The server answers a refused report with { errors: [...] } in plain words; show those.
  const errorText = async (res) => {
    try { return ((await res.json()).errors || []).join(' '); } catch (e) { return 'The server could not save this.'; }
  };

  // Sends everything waiting. Returns { sent, offline, signin, server }.
  // offline: no connection; signin: the phone needs to sign in again;
  // server: the server had a problem (try again later).
  async function run() {
    const result = { sent: 0, offline: false, signin: false, server: false };
    const stop = (res) => {
      if (res.status === 401) result.signin = true;
      else result.server = true;
    };

    // Figures first: they are small and get through on a weak signal.
    // Photos follow once their report is on the server.
    const entries = (await store.allEntries()).sort((a, b) => a.saved_at.localeCompare(b.saved_at));
    for (const entry of entries.filter((e) => e.state === 'waiting')) {
      let res;
      try { res = await sendEntry(entry); } catch (e) { result.offline = true; return result; }
      if (res.ok) {
        entry.state = 'sent';
        entry.error = null;
        entry.sent_at = new Date().toISOString();
        await put('entries', entry);
        result.sent += 1;
      } else if (res.status === 400) {
        entry.state = 'fix';
        entry.error = await errorText(res);
        await put('entries', entry);
      } else {
        stop(res);
        return result;
      }
    }

    for (const entry of entries.filter((e) => e.state === 'sent')) {
      for (const photo of (await store.photosFor(entry.entry_id)).filter((p) => p.state === 'waiting')) {
        let res;
        try { res = await sendPhoto(photo); } catch (e) { result.offline = true; return result; }
        if (res.ok) {
          // The phone keeps only the small preview, to save storage.
          photo.state = 'sent';
          photo.blob = null;
          await put('photos', photo);
        } else if (res.status === 404) {
          // The server does not have the report (for example the database
          // was reset). Send the report again on the next try.
          entry.state = 'waiting';
          await put('entries', entry);
          break;
        } else if (res.status === 400 || res.status === 413) {
          photo.state = 'failed';
          photo.error = await errorText(res);
          await put('photos', photo);
        } else {
          stop(res);
          return result;
        }
      }
    }

    await store.setMeta('last_sync', new Date().toISOString());
    return result;
  }

  // One send at a time, even if the page and the service worker both try.
  store.syncAll = function () {
    if (scope.navigator && scope.navigator.locks) return scope.navigator.locks.request('srca-field-sync', run);
    return run();
  };

  // Where each report is, in words staff understand.
  store.statusOf = function (entry, photos) {
    if (entry.state === 'fix') return { key: 'fix', label: 'Needs a fix' };
    if (entry.state === 'waiting') return { key: 'waiting', label: 'Waiting to send' };
    if (photos.some((p) => p.state === 'waiting')) return { key: 'waiting', label: 'Photos waiting' };
    if (photos.some((p) => p.state === 'failed')) return { key: 'fix', label: 'Photo not sent' };
    return { key: 'sent', label: 'Sent for review' };
  };

  // Sent reports older than 30 days leave the phone; the server has them.
  store.prune = async function () {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const entry of await store.allEntries()) {
      if (entry.state !== 'sent' || new Date(entry.sent_at).getTime() > cutoff) continue;
      const photos = await store.photosFor(entry.entry_id);
      if (photos.every((p) => p.state === 'sent')) await store.deleteEntry(entry.entry_id);
    }
  };

  // Reports or photos not yet on the server.
  store.unsentCount = async function () {
    let n = 0;
    for (const entry of await store.allEntries()) {
      if (store.statusOf(entry, await store.photosFor(entry.entry_id)).key !== 'sent') n += 1;
    }
    return n;
  };

  scope.FieldStore = store;
})(self);
