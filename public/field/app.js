// The field app's screens: the list of reports and the report form.
// Everything is saved on the phone first (FieldStore, in store.js) and sent
// when there is signal. Staff never have to think about connection.

(function () {
  const S = window.FieldStore;
  // Small helpers. $ finds an element by id; el builds one with a class and text;
  // today/shortDate work with the phone's local date, which is the date staff mean.
  const $ = (id) => document.getElementById(id);
  const form = $('entry-form');
  const MAX_PHOTOS = 6;
  const TYPE_LABELS = { visit: 'Project visit', people_served: 'People served', business_metrics: 'Business report', school_report: 'School report', story: 'Story' };
  // Which inputs each type needs, mirroring services/fieldEntries.js.
  const REQUIRED = {
    visit: ['note'],
    people_served: ['people_served'],
    business_metrics: ['employees', 'monthly_revenue', 'monthly_costs'],
    school_report: ['students_enrolled'],
    story: ['story_title', 'note'],
  };
  const NUMBER_FIELDS = ['people_served', 'employees', 'hours_worked', 'monthly_revenue', 'monthly_costs', 'students_enrolled', 'tuition_paid'];

  let projects = [];
  let editing = null; // { entry, photos, removed } while the form is open
  let signedIn = null; // true, false, or null when unknown (offline)
  let syncing = false;
  let unreachable = false; // the last send could not reach the server

  const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // ---------- Status strip ----------

  async function counts() {
    const entries = await S.allEntries();
    let waiting = 0;
    let fix = 0;
    for (const e of entries) {
      const st = S.statusOf(e, await S.photosFor(e.entry_id)).key;
      if (st === 'waiting') waiting += 1;
      if (st === 'fix') fix += 1;
    }
    return { total: entries.length, waiting, fix };
  }

  // Updates the status strip under the header with what is waiting, what needs a fix,
  // and whether sign-in is needed. Called after every save and every send attempt.
  async function showStrip(note) {
    const c = await counts();
    const strip = $('strip');
    let text;
    let tone = 'ok';
    if (note) { text = note; tone = 'busy'; }
    else if (!navigator.onLine || (unreachable && c.waiting)) { text = c.waiting ? `No signal. ${c.waiting} saved on this phone, will send later.` : 'No signal. You can still record reports.'; tone = 'off'; }
    else if (signedIn === false && c.waiting) { text = `Sign in to send ${c.waiting} saved report${c.waiting === 1 ? '' : 's'}.`; tone = 'warn'; }
    else if (c.fix) { text = `${c.fix} report${c.fix === 1 ? ' needs' : 's need'} a fix before sending.`; tone = 'warn'; }
    else if (c.waiting) { text = `${c.waiting} waiting to send.`; tone = 'busy'; }
    else { text = c.total ? 'All reports sent.' : 'Ready.'; }
    strip.textContent = text;
    strip.dataset.tone = tone;
    $('send-now').hidden = !(c.waiting && navigator.onLine && !syncing);
  }

  // ---------- Sending ----------

  async function sync() {
    if (syncing || !navigator.onLine) return showStrip();
    if (!(await finishSignOut())) return showStrip();
    syncing = true;
    await showStrip('Sending…');
    try {
      const result = await S.syncAll();
      unreachable = result.offline;
      if (result.signin) signedIn = false;
      if (result.sent) signedIn = true;
    } catch (e) {
      // Nothing is lost; the next try picks up where this stopped.
    }
    syncing = false;
    await renderList();
  }

  // Lets Android send in the background when signal returns, even if the
  // app has been closed. Other phones send next time the app is open.
  async function askBackgroundSync() {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg.sync) await reg.sync.register('field-sync');
    } catch (e) { /* not supported */ }
  }

  // Asks GET /field/api/me whether this phone's field session is still valid (72 hours
  // from sign-in). Offline we can't know, so signedIn stays null and nothing is blocked.
  async function checkSignIn() {
    if (!navigator.onLine) { signedIn = null; showSignOut(); return; }
    await finishSignOut();
    try {
      const res = await fetch('/field/api/me', { credentials: 'same-origin' });
      signedIn = res.ok;
    } catch (e) { signedIn = null; }
    showSignOut();
  }

  const PENDING_SIGNOUT = 'srca-field-signout-pending';
  const signOutPending = () => { try { return localStorage.getItem(PENDING_SIGNOUT) === '1'; } catch (e) { return false; } };

  // Tells the server to end this phone's field sign-in. Returns true once done.
  async function finishSignOut() {
    if (!signOutPending()) return true;
    try {
      const res = await fetch('/field/api/logout', { method: 'POST', credentials: 'same-origin' });
      if (!res.ok) return false;
      try { localStorage.removeItem(PENDING_SIGNOUT); } catch (e) { /* ignore */ }
      return true;
    } catch (e) { return false; }
  }

  // The Sign out button only shows while we know the phone is signed in.
  function showSignOut() {
    $('signout').hidden = signedIn !== true;
  }

  // Sign out: send what can be sent, say what is left, then end the field
  // sign-in. Saved reports and photos stay on the phone (Megan, 2 Dec 2026):
  // nothing a staff member recorded is ever deleted by signing out. Anything
  // unsent goes the next time someone signs in on this phone.
  async function signOut() {
    if (navigator.onLine && (await S.unsentCount())) {
      await showStrip('Sending your reports before you sign out…');
      try { await S.syncAll(); } catch (e) { /* counted below */ }
    }
    const left = await S.unsentCount();
    const warning = left
      ? `${left} report${left === 1 ? ' has' : 's have'} not been sent yet. ${left === 1 ? 'It stays' : 'They stay'} on this phone and will be sent the next time someone signs in here. Sign out?`
      : 'Sign out? Your reports have all been sent.';
    if (!confirm(warning)) { await renderList(); return; }
    // Offline, the server cannot be told yet. Remember it, and finish the
    // sign-out before anything is sent, so the next person's reports are
    // never sent under this person's name.
    try { localStorage.setItem(PENDING_SIGNOUT, '1'); } catch (e) { /* private mode */ }
    await finishSignOut();
    signedIn = false;
    location.replace('/field/');
  }

  // The list of projects and businesses for the form's dropdown. The last copy is kept
  // on the phone (meta store), so a new report can be written with no signal; with
  // signal it is refreshed from GET /field/api/projects.
  async function loadProjects() {
    projects = (await S.getMeta('projects')) || [];
    if (navigator.onLine) {
      try {
        const res = await fetch('/field/api/projects', { credentials: 'same-origin' });
        if (res.ok) {
          projects = await res.json();
          await S.setMeta('projects', projects);
        }
      } catch (e) { /* keep the saved list */ }
    }
  }

  const projectName = (id) => (projects.find((p) => p.project_id === Number(id)) || {}).name || 'Project';

  // ---------- List screen ----------

  async function renderList() {
    const list = $('reports');
    const entries = (await S.allEntries()).sort((a, b) => b.saved_at.localeCompare(a.saved_at));
    list.replaceChildren();
    for (const entry of entries) {
      const photos = await S.photosFor(entry.entry_id);
      const status = S.statusOf(entry, photos);
      const li = el('li');
      const sent = entry.state === 'sent';
      const item = el(sent ? 'div' : 'a', 'report');
      if (!sent) item.href = `#/edit/${entry.entry_id}`;
      const thumb = photos[0] && photos[0].thumb;
      if (thumb) {
        const img = el('img');
        img.src = thumb;
        img.alt = '';
        img.width = 56;
        img.height = 56;
        item.append(img);
      } else {
        item.append(el('span', 'report-noimg'));
      }
      const body = el('span', 'report-body');
      body.append(el('strong', '', projectName(entry.data.project_id)));
      body.append(el('span', 'muted', `${TYPE_LABELS[entry.data.entry_type]} · ${shortDate(entry.data.entry_date)}${photos.length ? ` · ${photos.length} photo${photos.length === 1 ? '' : 's'}` : ''}`));
      if (entry.error && entry.state === 'fix') body.append(el('span', 'report-error', entry.error));
      item.append(body);
      item.append(el('span', `tag tag-${status.key}`, status.label));
      li.append(item);
      list.append(li);
    }
    $('empty').hidden = entries.length > 0;
    $('signin').hidden = signedIn !== false;
    showSignOut();
    await showStrip();
  }

  // ---------- Form screen ----------

  function fillProjects(type) {
    const select = $('project_id');
    const current = select.value;
    select.replaceChildren(el('option', '', 'Choose one'));
    select.firstChild.value = '';
    // Business reports only make sense for SRCA's businesses.
    const list = type === 'business_metrics' ? projects.filter((p) => p.kind === 'business') : projects;
    const groups = {};
    list.forEach((p) => { (groups[p.pillar] = groups[p.pillar] || []).push(p); });
    Object.entries(groups).forEach(([pillar, items]) => {
      const group = el('optgroup');
      group.label = pillar;
      items.forEach((p) => {
        const opt = el('option', '', p.province ? `${p.name} (${p.province})` : p.name);
        opt.value = p.project_id;
        group.append(opt);
      });
      select.append(group);
    });
    select.value = current;
    $('project-hint').hidden = projects.length > 0;
  }

  // Shows only the fields for the chosen entry type (visit, people served, business
  // metrics, story), as the brief's field-entry table describes.
  function showType(type) {
    document.querySelectorAll('.group').forEach((g) => { g.hidden = g.dataset.type !== type; });
    $('note-label').textContent = type === 'story' ? 'The story' : type === 'visit' ? 'What happened on this visit?' : 'Note (optional)';
    fillProjects(type);
  }

  // Shows the GPS position (and its accuracy) if staff added one.
  function showPlace() {
    const { latitude, longitude, accuracy } = editing.entry.data;
    const has = latitude != null;
    $('place-text').textContent = has ? `Added: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}${accuracy ? ` (within ${Math.round(accuracy)} m)` : ''}` : 'Not added.';
    $('place-add').textContent = has ? 'Update location' : 'Add my location';
    $('place-clear').hidden = !has;
  }

  // One row per photo in the form: the preview, 'shows people', and the consent details
  // (who agreed; a guardian if children are shown), which the server requires.
  function addPhotoRow(photo) {
    const node = $('photo-template').content.firstElementChild.cloneNode(true);
    const id = photo.photo_id;
    node.dataset.id = id;
    node.querySelector('img').src = photo.thumb;
    node.querySelectorAll('[data-field]').forEach((input) => {
      const key = input.dataset.field;
      input.id = `${key}-${id}`;
      if (input.type === 'checkbox') input.checked = Boolean(photo[key]);
      else input.value = photo[key] || '';
    });
    node.querySelectorAll('label[data-for]').forEach((label) => { label.htmlFor = `${label.dataset.for}-${id}`; });
    const sync = () => {
      node.querySelector('[data-consent]').hidden = !node.querySelector('[data-field="shows_people"]').checked;
      node.querySelector('[data-guardian]').hidden = !node.querySelector('[data-field="children"]').checked;
    };
    node.addEventListener('change', sync);
    sync();
    node.querySelector('[data-remove]').addEventListener('click', () => {
      editing.photos = editing.photos.filter((p) => p.photo_id !== id);
      editing.removed.push(id);
      node.remove();
      $('photo-input').disabled = false;
    });
    $('photo-list').append(node);
    $('photo-input').disabled = editing.photos.length >= MAX_PHOTOS;
  }

  // Opens the form for a new report (no id) or a saved one (from the phone's database).
  // A report already sent can still be opened but not changed.
  async function openForm(entryId) {
    let entry;
    let photos = [];
    if (entryId) {
      entry = await S.getEntry(entryId);
      if (!entry || entry.state === 'sent') { location.hash = '#/'; return; }
      photos = await S.photosFor(entryId);
    } else {
      entry = { entry_id: crypto.randomUUID(), state: 'waiting', data: { entry_date: today() } };
    }
    editing = { entry, photos, removed: [] };
    form.reset();
    $('errors').hidden = true;
    $('form-title').textContent = entryId ? 'Edit report' : 'New report';
    $('delete').hidden = !entryId;
    $('photo-list').replaceChildren();
    const d = entry.data;
    const type = d.entry_type || '';
    form.querySelectorAll('[name="entry_type"]').forEach((r) => { r.checked = r.value === type; });
    showType(type);
    ['project_id', 'entry_date', 'note', 'story_title', 'story_consent_by', ...NUMBER_FIELDS].forEach((key) => {
      if (d[key] != null) form.elements[key].value = d[key];
    });
    photos.forEach(addPhotoRow);
    showPlace();
    showView('form');
    if (entry.error) showErrors(entry.error.split(/(?<=\.)\s+/));
  }

  // Lists problems at the top of the form and moves focus there, so the person (and a
  // screen reader) knows what to fix.
  function showErrors(messages) {
    const box = $('errors');
    box.replaceChildren(el('p', '', 'Please fix this before saving:'));
    const ul = el('ul');
    messages.forEach((m) => ul.append(el('li', '', m)));
    box.append(ul);
    box.hidden = false;
    box.focus();
  }

  // Same rules as the server, so problems show while staff can still fix
  // them in the field.
  function readForm() {
    const type = (form.querySelector('[name="entry_type"]:checked') || {}).value;
    const errors = [];
    if (!type) errors.push('Choose what you are reporting.');
    const value = (k) => form.elements[k].value.trim();
    if (!value('project_id')) errors.push('Choose a project or business.');
    if (!value('entry_date')) errors.push('Enter the date.');
    else if (value('entry_date') > today()) errors.push('The date cannot be in the future.');
    const data = { ...editing.entry.data, entry_id: editing.entry.entry_id, entry_type: type, project_id: Number(value('project_id')), entry_date: value('entry_date'), note: value('note') };
    NUMBER_FIELDS.forEach((k) => { delete data[k]; });
    delete data.story_title;
    delete data.story_consent_by;
    const groupFields = { people_served: ['people_served'], business_metrics: ['employees', 'hours_worked', 'monthly_revenue', 'monthly_costs'], school_report: ['students_enrolled', 'tuition_paid'], story: ['story_title', 'story_consent_by'] }[type] || [];
    groupFields.forEach((k) => {
      const v = value(k);
      if (v === '') return;
      if (NUMBER_FIELDS.includes(k)) {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0) errors.push(`${form.querySelector(`label[for="${k}"]`).textContent.replace(/\s*\(optional\)/, '')} must be 0 or more.`);
        data[k] = n;
      } else data[k] = v;
    });
    (REQUIRED[type] || []).forEach((k) => {
      if (data[k] === undefined || data[k] === '') errors.push(`${form.querySelector(`label[for="${k}"]`).textContent} is required.`);
    });
    return { data, errors };
  }

  // Collects each photo's consent answers and checks them before the report is saved.
  function readPhotos() {
    const errors = [];
    const photos = editing.photos.map((p) => {
      const row = document.querySelector(`.photo[data-id="${p.photo_id}"]`);
      const get = (k) => row.querySelector(`[data-field="${k}"]`);
      const next = { ...p, shows_people: get('shows_people').checked, consent_by: get('consent_by').value.trim(), children: get('children').checked, guardian: get('guardian').value.trim() };
      if (next.children && next.consent_by && !next.guardian) errors.push('A photo with children needs the parent or guardian who gave permission.');
      return next;
    });
    return { photos, errors: [...new Set(errors)] };
  }

  form.addEventListener('change', (e) => {
    if (e.target.name === 'entry_type') showType(e.target.value);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { data, errors } = readForm();
    const photoCheck = readPhotos();
    const all = [...errors, ...photoCheck.errors];
    if (all.length) return showErrors(all);
    const entry = { ...editing.entry, data, state: 'waiting', error: null, saved_at: editing.entry.saved_at || new Date().toISOString() };
    data.recorded_at = entry.saved_at;
    await S.saveEntry(entry, photoCheck.photos, editing.removed);
    // Ask Android not to clear saved reports when the phone is low on space.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    editing = null;
    location.hash = '#/';
    askBackgroundSync();
    sync();
  });

  $('delete').addEventListener('click', async () => {
    if (!editing || !confirm('Delete this report from the phone? It has not been sent.')) return;
    await S.deleteEntry(editing.entry.entry_id);
    editing = null;
    location.hash = '#/';
  });

  $('place-add').addEventListener('click', () => {
    if (!navigator.geolocation) { $('place-text').textContent = 'This phone cannot share its location.'; return; }
    $('place-text').textContent = 'Finding your location… this can take a minute outdoors.';
    // GPS works without signal; it only needs a view of the sky.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        Object.assign(editing.entry.data, { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy });
        showPlace();
      },
      (err) => { $('place-text').textContent = err.code === 1 ? 'Location is turned off for this app. Allow it in the phone settings.' : 'Could not find your location. Try again outside.'; },
      { enableHighAccuracy: true, timeout: 60000, maximumAge: 120000 }
    );
  });

  $('place-clear').addEventListener('click', () => {
    delete editing.entry.data.latitude;
    delete editing.entry.data.longitude;
    delete editing.entry.data.accuracy;
    showPlace();
  });

  // Photos are shrunk to 1280 px on the phone (about 200 KB instead of 4 MB)
  // so they send on a weak signal and fit on a low-storage phone. Drawing on
  // a canvas also drops the location and camera data stored in the file.
  async function shrink(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const draw = (max, quality) => {
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas;
    };
    const full = draw(1280);
    const blob = await new Promise((resolve) => full.toBlob(resolve, 'image/jpeg', 0.72));
    const thumb = draw(160).toDataURL('image/jpeg', 0.6);
    bitmap.close();
    return { blob, thumb };
  }

  $('photo-input').addEventListener('change', async (e) => {
    const files = [...e.target.files].slice(0, MAX_PHOTOS - editing.photos.length);
    e.target.value = '';
    for (const file of files) {
      try {
        const { blob, thumb } = await shrink(file);
        const photo = { photo_id: crypto.randomUUID(), entry_id: editing.entry.entry_id, blob, thumb, state: 'waiting', shows_people: false };
        editing.photos.push(photo);
        addPhotoRow(photo);
      } catch (err) {
        showErrors(['That photo could not be opened. Try another one.']);
      }
    }
  });

  // ---------- Screens and start-up ----------

  function showView(name) {
    $('view-list').hidden = name !== 'list';
    $('view-form').hidden = name !== 'form';
    window.scrollTo(0, 0);
  }

  // A tiny router on the address's #part: #/new opens a blank form, #/edit/<id> opens a
  // saved report, anything else shows the list. It works offline because nothing loads.
  async function route() {
    const hash = location.hash;
    if (hash === '#/new') return openForm(null);
    const edit = hash.match(/^#\/edit\/([0-9a-f-]{36})$/);
    if (edit) return openForm(edit[1]);
    editing = null;
    showView('list');
    renderList();
  }

  window.addEventListener('hashchange', route);
  window.addEventListener('online', async () => { await checkSignIn(); await loadProjects(); sync(); });
  window.addEventListener('offline', () => showStrip());
  $('send-now').addEventListener('click', sync);
  $('signout').addEventListener('click', signOut);

  // Offer "Install app" where Android allows it, so the app gets a home
  // screen icon and opens full screen.
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    $('install').hidden = false;
  });
  $('install').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $('install').hidden = true;
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/field/sw.js', { scope: '/field/', updateViaCache: 'none' }).catch(() => {});
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'synced') renderList(); });
  }

  (async function start() {
    await Promise.all([checkSignIn(), loadProjects()]);
    await S.prune();
    await route();
    sync();
    // Keep trying every minute while the app is open and something waits.
    setInterval(async () => {
      if (document.visibilityState === 'visible' && navigator.onLine && (await counts()).waiting) sync();
    }, 60000);
  })();
})();
