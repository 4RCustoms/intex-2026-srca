// Everything the phone keeps, and sending it to the server.
// Loaded by the page and by the service worker, so sending works from either
// (the service worker sends in the background when signal returns).
//
// A report is sent first, with the new people and workers it names, then its
// photos one by one. The server ignores anything it already has (the IDs are
// made here), so sending again after a dropped connection is always safe.

(function (scope) {
  const DB_NAME = 'srca-field';
  // Version 2 added the saved lists of people and workers.
  const DB_VERSION = 2;
  const STORES = { entries: 'entry_id', photos: 'photo_id', meta: 'key', people: 'person_id', workers: 'worker_id' };
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      // Why: only add what is missing. A phone coming from version 1 has
      // unsent reports and photos in here, and they must survive the upgrade.
      request.onupgradeneeded = () => {
        const db = request.result;
        Object.keys(STORES).forEach((name) => {
          if (db.objectStoreNames.contains(name)) return;
          const made = db.createObjectStore(name, { keyPath: STORES[name] });
          if (name === 'photos') made.createIndex('entry_id', 'entry_id');
        });
      };
      // Why: no "blocked" handler on purpose. The old service worker may hold
      // the version 1 database for a moment; the open simply waits for it.
      request.onsuccess = () => {
        const db = request.result;
        // Let a newer copy of the app upgrade the database without waiting on us.
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      request.onerror = () => { dbPromise = null; reject(request.error); };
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

  // Turns an IndexedDB request into a promise, so the code can use await.
  const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  const all = (name) => tx(name, 'readonly', (s) => req(s.getAll()));
  const put = (name, value) => tx(name, 'readwrite', (s) => { s.put(value); });
  const api = (path, options) => fetch(path, { credentials: 'same-origin', ...options });

  const store = {
    allEntries: () => all('entries'),
    getEntry: (id) => tx('entries', 'readonly', (s) => req(s.get(id))),
    photosFor: (id) => tx('photos', 'readonly', (s) => req(s.index('entry_id').getAll(id))),
    allPeople: () => all('people'),
    allWorkers: () => all('workers'),
    // A person or worker added on this phone. local marks it as ours to send;
    // it rides along with the first report that names it.
    addPerson: (person) => put('people', { person_no: null, ...person, synced: false, local: true }),
    addWorker: (worker) => put('workers', { ...worker, synced: false, local: true }),
    getMeta: (key) => tx('meta', 'readonly', (s) => req(s.get(key))).then((r) => (r ? r.value : undefined)),
    setMeta: (key, value) => put('meta', { key, value }),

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

  // ---------- Signing out ----------

  // Names of people served leave the phone when the sign-in ends. People and
  // workers the server does not have yet stay: a waiting report still needs
  // to send them.
  function forgetNames() {
    return tx(['people', 'workers', 'meta'], 'readwrite', async (people, workers, meta) => {
      for (const s of [people, workers]) {
        (await req(s.getAll())).filter((row) => row.synced === true).forEach((row) => s.delete(row[s.keyPath]));
      }
      meta.delete('me');
    });
  }

  // Tells the server to end this phone's sign-in. Returns true once done.
  async function finishSignOut() {
    if (!(await store.getMeta('signout_pending'))) return true;
    try {
      let res = await api('/field/logout', { method: 'POST' });
      // A server from before this release only knows the old address.
      if (res.status === 404) res = await api('/field/api/logout', { method: 'POST' });
      if (!res.ok) return false;
      await store.setMeta('signout_pending', false);
      return true;
    } catch (e) { return false; }
  }

  // Sign out. With no signal the server cannot be told yet, so the phone
  // remembers it and finishes the sign-out before anything is sent: the next
  // person's reports must never go under this person's sign-in.
  store.signOut = async function () {
    await store.setMeta('signout_pending', true);
    await forgetNames();
    return finishSignOut();
  };

  // ---------- Sending ----------

  // The report as the server wants it. Built when it is sent, not when it is
  // saved, so it carries exactly the people and workers the server still
  // lacks at that moment.
  async function bodyFor(entry) {
    const data = entry.data;
    // A report saved by the app before this release: send it as it is.
    if (!data.record_type) return { body: data, people: [], workers: [] };
    const body = { ...data };
    if (entry.staff_user_id) body.recorded_by = entry.staff_user_id;
    const unsent = async (name, ids) => {
      const rows = new Map((await all(name)).map((row) => [row[STORES[name]], row]));
      return [...new Set(ids)].map((id) => rows.get(id)).filter((row) => row && row.local && row.synced !== true);
    };
    const people = data.served_mode === 'named' ? await unsent('people', data.people || []) : [];
    const workers = await unsent('workers', (data.wages || []).map((w) => w.worker_id));
    if (people.length) body.people_new = people.map((p) => ({ person_id: p.person_id, first_name: p.first_name, family_name: p.family_name, age_group: p.age_group, consent_by: p.consent_by, consent_at: p.consent_at }));
    if (workers.length) body.workers_new = workers.map((w) => ({ worker_id: w.worker_id, full_name: w.full_name }));
    return { body, people, workers };
  }

  // One photo, as the raw JPEG body, with its consent details in the address.
  // The server checks and re-encodes it before storing it.
  function sendPhoto(photo) {
    const receipt = photo.kind === 'receipt';
    const q = new URLSearchParams({
      entry_id: photo.entry_id,
      kind: receipt ? 'receipt' : 'photo',
      shows_people: photo.shows_people && !receipt ? '1' : '0',
      consent_by: photo.consent_by || '',
      children: photo.children ? '1' : '0',
      guardian: photo.guardian || '',
    });
    return api(`/field/api/photos/${photo.photo_id}?${q}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: photo.blob });
  }

  // The server answers a refused report with { errors: [...] } in plain words; show those.
  const errorText = async (res) => {
    try { return ((await res.json()).errors || []).join(' ') || 'The server could not save this.'; } catch (e) { return 'The server could not save this.'; }
  };
  // Answers that will be the same however often we ask: bad data, too large, not readable.
  const REFUSED = [400, 413, 415, 422];

  // Replaces a saved list with the server's copy, keeping what this phone
  // added and the server does not have yet.
  function replaceList(name, list) {
    const key = STORES[name];
    return tx(name, 'readwrite', async (s) => {
      const have = new Map((await req(s.getAll())).map((row) => [row[key], row]));
      const ids = new Set(list.map((row) => row[key]));
      have.forEach((row, id) => {
        if (ids.has(id)) return;
        if (!row.local) s.delete(id);
        // Why: we thought the server had this one and it does not (its report
        // was refused, or the answer was for another database). Send it again
        // with the next report that names it.
        else if (row.synced === true) s.put({ ...row, synced: false });
      });
      list.forEach((row) => {
        const mine = have.get(row[key]);
        s.put({ ...(mine && mine.local ? mine : {}), ...row, synced: true });
      });
    });
  }

  // Fetches who is signed in and the three lists the forms need. Only the
  // page asks for this (opts.lists); the service worker just sends.
  async function refreshLists(result) {
    let res;
    try { res = await api('/field/api/me'); } catch (e) { result.offline = true; return; }
    if (res.status === 401) { result.signin = true; await forgetNames(); return; }
    if (!res.ok) { result.server = true; return; }
    const me = await res.json();
    await store.setMeta('me', { staff_user_id: me.staff_user_id, name: me.name, role: me.role });
    result.me = true;
    for (const name of ['projects', 'people', 'workers']) {
      try { res = await api(`/field/api/${name}`); } catch (e) { result.offline = true; return; }
      // Any refusal leaves the phone's copy in place.
      if (!res.ok) continue;
      const list = await res.json();
      if (!Array.isArray(list)) continue;
      if (name === 'projects') await store.setMeta('projects', list);
      else await replaceList(name, list);
    }
  }

  // Sends everything waiting. Returns { sent, offline, signin, server, me }.
  // offline: no connection; signin: the phone needs to sign in again;
  // server: the server had a problem with something (try again later).
  async function run(opts) {
    const result = { sent: 0, offline: false, signin: false, server: false, me: false };
    if (!(await finishSignOut())) { result.offline = true; return result; }

    // Figures first: they are small and get through on a weak signal.
    // Photos follow once their report is on the server.
    const entries = (await store.allEntries()).sort((a, b) => a.saved_at.localeCompare(b.saved_at));
    for (const entry of entries.filter((e) => e.state === 'waiting')) {
      const { body, people, workers } = await bodyFor(entry);
      let res;
      try {
        res = await api('/field/api/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      } catch (e) { result.offline = true; return result; }
      if (res.ok) {
        // The server saves new people and workers even when it already had
        // the report, so they are safe to mark on a repeat too.
        await tx(['entries', 'people', 'workers'], 'readwrite', (e, p, w) => {
          e.put({ ...entry, state: 'sent', error: null, sent_at: new Date().toISOString() });
          people.forEach((row) => p.put({ ...row, synced: true }));
          workers.forEach((row) => w.put({ ...row, synced: true }));
        });
        entry.state = 'sent';
        result.sent += 1;
      } else if (REFUSED.includes(res.status)) {
        await put('entries', { ...entry, state: 'fix', error: await errorText(res) });
        entry.state = 'fix';
      } else if (res.status === 401) {
        result.signin = true;
        await forgetNames();
        return result;
      } else {
        // Why: one report the server cannot save must not hold up every
        // report behind it. It stays waiting and is tried again later.
        result.server = true;
      }
    }

    for (const entry of entries.filter((e) => e.state === 'sent')) {
      for (const photo of (await store.photosFor(entry.entry_id)).filter((p) => p.state === 'waiting')) {
        let res;
        try { res = await sendPhoto(photo); } catch (e) { result.offline = true; return result; }
        if (res.ok) {
          // The phone keeps only the small preview, to save storage.
          await put('photos', { ...photo, state: 'sent', blob: null });
        } else if (res.status === 404) {
          // The server does not have the report (for example the database
          // was reset). Send the report again on the next try.
          await put('entries', { ...entry, state: 'waiting' });
          result.server = true;
          break;
        } else if (REFUSED.includes(res.status)) {
          await put('photos', { ...photo, state: 'failed', error: await errorText(res) });
        } else if (res.status === 401) {
          result.signin = true;
          await forgetNames();
          return result;
        } else {
          result.server = true;
        }
      }
    }

    if (opts && opts.lists) await refreshLists(result);
    if (!result.offline && !result.signin) await store.setMeta('last_sync', new Date().toISOString());
    return result;
  }

  // One send at a time, even if the page and the service worker both try.
  store.syncAll = function (opts) {
    const locks = scope.navigator && scope.navigator.locks;
    return locks ? locks.request('srca-field-sync', () => run(opts)) : run(opts);
  };

  // Where each report is, in words staff understand.
  store.statusOf = function (entry, photos) {
    if (entry.state === 'fix') return { key: 'fix', label: 'Needs a fix' };
    if (entry.state === 'waiting') return { key: 'waiting', label: 'Waiting to send' };
    if (photos.some((p) => p.state === 'waiting')) return { key: 'waiting', label: 'Photos waiting' };
    if (photos.some((p) => p.state === 'failed')) return { key: 'fix', label: 'Photo not sent' };
    return { key: 'sent', label: 'Sent' };
  };

  // What the status strip needs: reports waiting, photos waiting on reports
  // already sent, reports to fix, reports fully sent, and when the last went.
  store.counts = async function () {
    const c = { total: 0, waiting: 0, photos: 0, fix: 0, sent: 0, lastSent: null };
    for (const entry of await store.allEntries()) {
      const photos = await store.photosFor(entry.entry_id);
      c.total += 1;
      if (entry.state === 'waiting') c.waiting += 1;
      else if (entry.state === 'fix') c.fix += 1;
      else {
        const left = photos.filter((p) => p.state === 'waiting').length;
        c.photos += left;
        if (!left) c.sent += 1;
        if (entry.sent_at && (!c.lastSent || entry.sent_at > c.lastSent)) c.lastSent = entry.sent_at;
      }
    }
    return c;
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

  scope.FieldStore = store;
})(self);
