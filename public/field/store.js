// Everything the phone keeps, and sending it to the server.
// Loaded by the page and by the service worker, so sending works from either
// (the service worker sends in the background when signal returns).
//
// A report is sent first, with the new people and workers it names, then its
// photos one by one. The server ignores anything it already has (the IDs are
// made here), so sending again after a dropped connection is always safe.
//
// A report the office already has is never overwritten. If the phone's copy
// differs from the office's (the answer to a send was lost and staff changed
// the report before it went again), the report is marked "conflict" and staff
// choose which version to keep. What they keep from the phone is sent as a
// correction, which the office accepts or dismisses in the Review Queue.

// Why a wrapper that takes `scope`: this file runs in the page and in the service
// worker, and `self` (passed in at the bottom) is the global object in both.
(function (scope) {
  const DB_NAME = 'srca-field';
  // Version 2 added the saved lists of people and workers.
  const DB_VERSION = 2;
  const STORES = { entries: 'entry_id', photos: 'photo_id', meta: 'key', people: 'person_id', workers: 'worker_id' };
  let dbPromise = null;

  // Opens the phone's database once and shares that one connection with every caller.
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
  // Why a time limit: on a weak signal a request can hang for minutes
  // without failing, and nothing else is sent while it does. Giving up
  // counts as "no connection", so the next try sends it again.
  const api = (path, options, ms) => {
    // A browser too old for AbortController still sends, only without the time limit.
    // credentials is set because older browsers send no cookie unless asked, and the API needs the sign-in cookie.
    if (typeof AbortController === 'undefined') return fetch(path, { credentials: 'same-origin', ...options });
    const c = new AbortController();
    // 45 seconds unless the caller asks for longer. Photos do.
    const t = setTimeout(() => c.abort(), ms || 45000);
    const done = () => clearTimeout(t);
    return fetch(path, { credentials: 'same-origin', ...options, signal: c.signal }).then((r) => { done(); return r; }, (e) => { done(); throw e; });
  };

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

    // The report being sent this moment (page sends only), so the form can
    // refuse to save over it.
    sendingId: null,

    // Removes a report and its photos in one transaction, so no photo is left behind without its report.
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

  // ---------- Two versions ----------

  // The items staff can choose between, one plain value each. The server
  // accepts a correction for exactly these (services/fieldEntries.js).
  function items(d) {
    const lat = Number(d.latitude);
    const lng = Number(d.longitude);
    // 0, 0 is what a broken GPS reading gives, so it counts as no location. The server does the same.
    const located = d.latitude != null && d.longitude != null && !(lat === 0 && lng === 0);
    // In the order the screen lists them.
    const f = { entry_date: d.entry_date || '' };
    if (d.record_type === 'visit') f.visit_status = d.visit_status || '';
    f.note = d.note || '';
    f.extra_note = d.extra_note || '';
    if (d.record_type === 'visit' || d.record_type === 'business') {
      if (d.monthly) f.monthly = { month: d.monthly.month, workers: Number(d.monthly.workers), hours: Number(d.monthly.hours), money_in: Number(d.monthly.money_in), money_out: Number(d.monthly.money_out) };
    } else {
      if (d.served_mode === 'headcount') f.headcount = Number(d.headcount);
      if (d.activity_kind === 'funded' && d.spending_type) f.amount = Number(d.amount);
    }
    // The server keeps six decimal places, so compare at six.
    f.location = located ? { latitude: Math.round(lat * 1e6) / 1e6, longitude: Math.round(lng * 1e6) / 1e6 } : null;
    f.place_text = d.place_text || '';
    return f;
  }

  // The rest of a report: parts that cannot be corrected from the phone.
  // Each is boiled down to a string so two copies can be compared.
  function parts(d) {
    const funded = d.activity_kind === 'funded';
    // A Business record's cost rows, or a People Served record with rows from before Business records.
    const costRows = d.record_type === 'business' || (funded && !d.spending_type);
    const rows = (list, id, a, b, c) => (list || []).map((r) => [r[id], r[a], Number(r[b]), Number(r[c])].join('|')).sort().join(';');
    return {
      'the project': String(d.project_id),
      'the monthly numbers': d.record_type === 'visit' || d.record_type === 'business' ? String(Boolean(d.monthly)) : '',
      'the people on it': d.record_type === 'served' ? `${d.served_mode}:${d.served_mode === 'named' ? [...new Set(d.people || [])].sort().join(',') : ''}` : '',
      'the kind of help': d.record_type === 'served' ? `${d.activity_kind}:${funded ? d.spending_type || '' : ''}` : '',
      'the spending rows': costRows ? `${rows(d.materials, 'material_id', 'item', 'quantity', 'unit_price')}/${rows(d.wages, 'wage_id', 'worker_id', 'hours', 'amount')}` : '',
      'the story': d.story ? `${d.story.title}|${d.story.text}` : '',
    };
  }

  // How the phone's copy of a report differs from the office's.
  // fields: [{ key, mine, office }] for items staff can choose between.
  // other: names of the parts that differ and cannot be chosen here.
  store.diff = function (mine, office) {
    const a = items(mine);
    const b = items(office);
    const fields = Object.keys(a).filter((key) => key in b && JSON.stringify(a[key]) !== JSON.stringify(b[key])).map((key) => ({ key, mine: a[key], office: b[key] }));
    const pa = parts(mine);
    const pb = parts(office);
    return { fields, other: Object.keys(pa).filter((key) => pa[key] !== pb[key]) };
  };

  // Staff chose, for every item that differs, 'mine' or 'office'
  // (picks: { note: 'mine', entry_date: 'office' }). The report on the phone
  // becomes the office's copy with the chosen items from the phone laid over
  // it. Those items wait to be sent as a correction; with none, the report is
  // simply sent. Returns the new state, or null if the report is no longer
  // waiting for a choice or an item has no choice.
  store.resolve = function (entryId, picks) {
    return tx('entries', 'readwrite', async (entries) => {
      const row = await req(entries.get(entryId));
      if (!row || row.state !== 'conflict' || !row.office) return null;
      const d = store.diff(row.data, row.office);
      if (d.fields.some((f) => picks[f.key] !== 'mine' && picks[f.key] !== 'office')) return null;
      const fields = {};
      const data = { ...row.office, recorded_at: row.data.recorded_at };
      d.fields.filter((f) => picks[f.key] === 'mine').forEach((f) => {
        fields[f.key] = f.mine;
        if (f.key !== 'location') data[f.key] = f.mine;
        else if (f.mine) Object.assign(data, f.mine, { accuracy: row.data.accuracy });
        else { delete data.latitude; delete data.longitude; }
      });
      const next = { ...row, data, error: null };
      delete next.office;
      delete next.correction;
      if (Object.keys(fields).length) Object.assign(next, { state: 'correction', correction: { correction_id: scope.crypto.randomUUID(), fields } });
      else Object.assign(next, { state: 'sent', sent_at: new Date().toISOString() });
      entries.put(next);
      return next.state;
    });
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
    // A photo is far bigger than a report, so it gets longer on slow 3G.
    return api(`/field/api/photos/${photo.photo_id}?${q}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: photo.blob }, 120000);
  }

  // The server answers a refused report with { errors: [...] } in plain words; show those.
  const errorText = async (res) => {
    try { return ((await res.json()).errors || []).join(' ') || 'The server could not save this.'; } catch (e) { return 'The server could not save this.'; }
  };
  // Answers that will be the same however often we ask: bad data, too large, not readable.
  const REFUSED = [400, 413, 415, 422];

  // Replaces a saved list with the server's copy, keeping what this phone
  // added and the server does not have yet.
  // `removed` holds IDs the office took off the list: those go from the phone
  // even if this phone added them.
  function replaceList(name, list, removed) {
    const key = STORES[name];
    const gone = new Set(removed || []);
    return tx(name, 'readwrite', async (s) => {
      const have = new Map((await req(s.getAll())).map((row) => [row[key], row]));
      const ids = new Set(list.map((row) => row[key]));
      have.forEach((row, id) => {
        if (ids.has(id)) return;
        if (!row.local || gone.has(id)) s.delete(id);
        // Why: we thought the server had this one and it does not (its report
        // was refused, or the answer was for another database). Send it again
        // with the next report that names it.
        else if (row.synced === true) s.put({ ...row, synced: false });
      });
      list.forEach((row) => {
        const mine = have.get(row[key]);
        // The server's values win. A row this phone added keeps its local mark.
        s.put({ ...(mine && mine.local ? mine : {}), ...row, synced: true });
      });
    });
  }

  // Fetches who is signed in and the three lists the forms need. Only the
  // page asks for this (opts.lists); the service worker just sends.
  async function refreshLists(result) {
    let res;
    try { res = await api('/field/api/me'); } catch (e) { result.offline = true; return; }
    // Why: A sign-in the server has ended is treated like signing out, so the saved names leave the phone.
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
      else if (name === 'people') {
        // Any problem here leaves today's behaviour: nothing extra is dropped.
        let removed = [];
        try {
          const r = await api('/field/api/people/removed');
          if (r.ok) removed = await r.json();
        } catch (e) { /* keep going with the list we have */ }
        await replaceList(name, list, Array.isArray(removed) ? removed : []);
      } else await replaceList(name, list);
    }
  }

  // Writes a report's new state, but only if the phone still holds the copy
  // that was sent. Why: a report staff deleted meanwhile must stay deleted,
  // and one they changed must stay waiting so the change is not passed off as
  // sent. Returns true when it wrote.
  async function mark(entries, sentCopy, change) {
    const row = await req(entries.get(sentCopy.entry_id));
    if (!row || row.state !== sentCopy.state || JSON.stringify(row.data) !== JSON.stringify(sentCopy.data)) return false;
    entries.put({ ...row, ...change });
    return true;
  }

  // Sends everything waiting. Returns { sent, offline, signin, server, me }.
  // offline: no connection; signin: the phone needs to sign in again;
  // server: the server had a problem with something (try again later).
  async function run(opts) {
    const result = { sent: 0, offline: false, signin: false, server: false, me: false };
    if (!(await finishSignOut())) { result.offline = true; return result; }

    // Figures first: they are small and get through on a weak signal.
    // Photos follow once their report is on the server.
    // Why twice at most: a report changed while it was on its way stays
    // waiting, and the second pass sends it again so the answer says how the
    // office's copy differs.
    for (let pass = 0; pass < 2; pass += 1) {
      let again = false;
      // Oldest first, so reports reach the office in the order they were saved.
      const waiting = (await store.allEntries()).filter((e) => e.state === 'waiting').sort((a, b) => a.saved_at.localeCompare(b.saved_at));
      for (const snap of waiting) {
        // Why read it again: staff can change or delete a waiting report while
        // the ones before it are going up. Send what is on the phone now.
        const entry = await store.getEntry(snap.entry_id);
        if (!entry || entry.state !== 'waiting') continue;
        const { body, people, workers } = await bodyFor(entry);
        let res;
        store.sendingId = entry.entry_id;
        try {
          res = await api('/field/api/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        } catch (e) { result.offline = true; return result; } finally { store.sendingId = null; }
        if (res.ok) {
          // The office already had this report (duplicate) and sent its copy:
          // see whether the phone's copy is the same.
          let office = null;
          try { const answer = await res.json(); if (answer && answer.duplicate && answer.office) office = answer.office; } catch (e) { /* an answer with no body: treat as saved */ }
          // The server saves new people and workers even when it already had
          // the report, so they are safe to mark on a repeat too.
          const outcome = await tx(['entries', 'people', 'workers'], 'readwrite', async (e, p, w) => {
            people.forEach((row) => p.put({ ...row, synced: true }));
            workers.forEach((row) => w.put({ ...row, synced: true }));
            const row = await req(e.get(entry.entry_id));
            // Deleted meanwhile: it stays deleted.
            if (!row || row.state !== 'waiting') return 'gone';
            // Changed while this copy was on its way: keep it waiting. The
            // next pass sends it again and learns what the office has.
            if (JSON.stringify(row.data) !== JSON.stringify(entry.data)) return 'changed';
            if (office) {
              const d = store.diff(row.data, office);
              // Never passed off as sent: staff choose which version to keep.
              if (d.fields.length || d.other.length) { e.put({ ...row, state: 'conflict', office, error: null }); return 'conflict'; }
            }
            e.put({ ...row, state: 'sent', error: null, sent_at: new Date().toISOString() });
            return 'sent';
          });
          if (outcome === 'sent') result.sent += 1;
          if (outcome === 'changed') again = true;
        } else if (REFUSED.includes(res.status)) {
          const error = await errorText(res);
          await tx('entries', 'readwrite', (e) => mark(e, entry, { state: 'fix', error }));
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
      if (!again) break;
    }

    // Corrections: what staff chose to keep from the phone on a report the
    // office already has. Small, so they go before the photos.
    for (const snap of (await store.allEntries()).filter((e) => e.state === 'correction' && e.correction)) {
      let res;
      try {
        res = await api(`/field/api/entries/${snap.entry_id}/corrections`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snap.correction) });
      } catch (e) { result.offline = true; return result; }
      // Only if the phone still holds the correction that was sent.
      const settle = (change) => tx('entries', 'readwrite', async (e) => {
        const row = await req(e.get(snap.entry_id));
        if (!row || row.state !== 'correction' || !row.correction || row.correction.correction_id !== snap.correction.correction_id) return;
        const next = { ...row, ...change };
        delete next.correction;
        e.put(next);
      });
      if (res.ok) {
        await settle({ state: 'sent', error: null, sent_at: new Date().toISOString() });
        result.sent += 1;
      } else if (res.status === 404) {
        // The office does not have the report after all: send all of it.
        await settle({ state: 'waiting', error: null });
        result.server = true;
      } else if (REFUSED.includes(res.status)) {
        // Staff can open it, change it and save again.
        await settle({ state: 'fix', error: await errorText(res) });
      } else if (res.status === 401) {
        result.signin = true;
        await forgetNames();
        return result;
      } else {
        result.server = true;
      }
    }

    // Photos of every sent report, read fresh so this run's reports count.
    // A report waiting for a choice or a correction is on the server too, so its photos can go.
    const sent = (await store.allEntries()).filter((e) => ['sent', 'conflict', 'correction'].includes(e.state)).sort((a, b) => a.saved_at.localeCompare(b.saved_at));
    for (const entry of sent) {
      for (const photo of (await store.photosFor(entry.entry_id)).filter((p) => p.state === 'waiting')) {
        let res;
        try { res = await sendPhoto(photo); } catch (e) { result.offline = true; return result; }
        if (res.ok) {
          // The phone keeps only the small preview, to save storage.
          await put('photos', { ...photo, state: 'sent', blob: null });
        } else if (res.status === 404) {
          // The server does not have the report (for example the database
          // was reset). Send the report again on the next try.
          await tx('entries', 'readwrite', (e) => mark(e, entry, { state: 'waiting' }));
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
    // A browser without Web Locks sends without the lock. A double send is still safe: the server ignores IDs it already has.
    const locks = scope.navigator && scope.navigator.locks;
    return locks ? locks.request('srca-field-sync', () => run(opts)) : run(opts);
  };

  // Where each report is, in words staff understand.
  store.statusOf = function (entry, photos) {
    if (entry.state === 'fix') return { key: 'fix', label: 'Needs a fix' };
    if (entry.state === 'conflict') return { key: 'choose', label: 'Two versions' };
    if (entry.state === 'correction') return { key: 'waiting', label: 'Change waiting to send' };
    if (entry.state === 'waiting') return { key: 'waiting', label: 'Waiting to send' };
    if (photos.some((p) => p.state === 'waiting')) return { key: 'waiting', label: 'Photos waiting' };
    if (photos.some((p) => p.state === 'failed')) return { key: 'fix', label: 'Photo not sent' };
    return { key: 'sent', label: 'Sent' };
  };

  // What the status strip needs: reports (and corrections) waiting, photos
  // waiting on reports the office has, reports to fix, reports with two
  // versions to choose between, reports fully sent, and when the last went.
  store.counts = async function () {
    const c = { total: 0, waiting: 0, photos: 0, fix: 0, conflict: 0, sent: 0, lastSent: null };
    for (const entry of await store.allEntries()) {
      const photos = await store.photosFor(entry.entry_id);
      c.total += 1;
      if (entry.state === 'waiting' || entry.state === 'correction') c.waiting += 1;
      else if (entry.state === 'fix') c.fix += 1;
      else {
        const left = photos.filter((p) => p.state === 'waiting').length;
        c.photos += left;
        if (entry.state === 'conflict') c.conflict += 1;
        else if (!left) c.sent += 1;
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
      // Only when every photo has gone too, so an unsent photo is never deleted with its report.
      if (photos.every((p) => p.state === 'sent')) await store.deleteEntry(entry.entry_id);
    }
  };

  scope.FieldStore = store;
})(self);
