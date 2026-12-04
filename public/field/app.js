// The field app's screens: Home, To send and My entries (the bottom tabs),
// the forms (Project Visit, People Served and Business), the "Saved" screen and
// the "Two versions" screen (a report the office has in another version).
// Everything is saved on the phone first (FieldStore, in store.js) and sent
// by itself when there is signal. Staff never press a send button.

// Wrapped in a function so these names stay private and cannot clash with store.js.
(function () {
  const S = window.FieldStore;
  const $ = (id) => document.getElementById(id);
  const form = $('entry-form');
  // Why: the people, rows and money limits are the ones the server checks
  // (services/fieldEntries.js), so a report that saves on the phone is not refused
  // later when staff have left the site. Photos stop at 6 here, inside the
  // server's limit of 10 (routes/field/index.js).
  const MAX_PHOTOS = 6;
  const MAX_PEOPLE = 200;
  const MAX_ROWS = 30;
  const MAX_MONEY = 100000000;
  const STATUS_WORDS = { on_track: 'On track', needs_attention: 'Needs attention', complete: 'Complete' };
  // Reports saved by the app before this release keep their old names.
  const OLD_LABELS = { visit: 'Project visit', people_served: 'People served', business_metrics: 'Business report', school_report: 'School report', story: 'Story' };

  let projects = [];
  let people = [];
  let workers = [];
  let me = null; // { staff_user_id, name, role } from the last time the server answered
  let editing = null; // { entry, type, photos, removed, receipt, people, place, placeFailed, wageRow, legacyMonthly } while the form is open
  let signedIn = null; // true, false, or null when unknown (no signal yet)
  let asked = false; // true once the first send has finished, whatever it found
  // Why two flags: only one send runs at a time, so a report cannot go twice. A
  // send asked for while one is running is remembered and runs straight after.
  let sending = false;
  let sendAgain = false;
  let unreachable = false; // the last send could not reach the server
  let view = 'home';

  // The phone's local date is the date staff mean.
  const today = () => {
    const d = new Date();
    // toISOString gives the UTC day, so the time zone offset is taken off first to get the phone's own day.
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  // Why textContent: names and notes typed by staff are put on the page as plain
  // text, never as HTML, so nothing typed can run as a script.
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const option = (value, text) => { const o = el('option', '', text); o.value = value; return o; };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const round2 = (n) => Math.round(n * 100) / 100;
  const money = (n) => `SBD ${Number(n || 0).toLocaleString('en', { maximumFractionDigits: 2 })}`;
  // An empty box is "not answered", never zero.
  const num = (v) => (String(v).trim() === '' ? NaN : Number(v));
  const radio = (name) => form.elements[name].value;
  const personName = (p) => `${p.first_name} ${p.family_name}`;
  const byId = (list, key, id) => list.find((row) => row[key] === id);
  const project = (id) => byId(projects, 'project_id', Number(id));
  // Why: admins can add pillars, so only the Education slug gets the school
  // options; everything else gets materials and wages. The name is a fallback
  // for a project list saved before the server sent slugs.
  const isEducation = (p) => (p.pillar_slug ? p.pillar_slug === 'education' : p.pillar === 'Education');
  // A Business record is only for a project the office marked as a business.
  const isBusiness = (p) => p.kind === 'business' || p.is_business === true;

  // ---------- Online or offline ----------

  // The word in the top bar. Offline means the phone says so, or the last
  // try could not reach the server (a signal too weak to use).
  function showNet() {
    const on = navigator.onLine && !unreachable;
    $('net').dataset.on = on ? '1' : '0';
    $('net-word').textContent = on ? 'Online' : 'Offline';
  }

  // ---------- Status strip ----------

  // Says in plain words what is waiting and what was sent. Called after
  // every save and every send.
  async function showStrip(note) {
    const c = await S.counts();
    const strip = $('strip');
    const unsent = c.waiting + c.photos;
    const parts = [];
    let tone = 'ok';
    if (c.fix) parts.push(`${plural(c.fix, 'report needs', 'reports need')} a fix. Open ${c.fix === 1 ? 'it' : 'them'} in To send.`);
    if (c.conflict) parts.push(`${plural(c.conflict, 'report has', 'reports have')} two versions. Open ${c.conflict === 1 ? 'it' : 'them'} in To send and choose.`);
    if (note) { parts.push(note); tone = 'busy'; }
    else if (!navigator.onLine || (unreachable && unsent)) {
      parts.push(c.waiting ? `No signal. ${plural(c.waiting, 'report', 'reports')} saved on this phone. ${c.waiting === 1 ? 'It sends' : 'They send'} when signal returns.`
        : c.photos ? `No signal. ${plural(c.photos, 'photo', 'photos')} will send when signal returns.`
          : 'No signal. Keep working: everything is saved on this phone.');
      tone = 'off';
    } else if (signedIn === false && unsent) { parts.push(`Sign in to send ${c.waiting ? plural(c.waiting, 'saved report', 'saved reports') : plural(c.photos, 'photo', 'photos')}.`); tone = 'warn'; }
    else if (c.waiting) { parts.push(`${plural(c.waiting, 'report', 'reports')} waiting to send.`); tone = 'busy'; }
    else if (c.photos) { parts.push(`Reports sent. ${plural(c.photos, 'photo', 'photos')} still sending.`); tone = 'busy'; }
    else if (c.sent) {
      const at = c.lastSent ? new Date(c.lastSent).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
      parts.push(`${c.sent === 1 ? 'Your report is' : `All ${c.sent} reports are`} sent.${at ? ` Last one ${at}.` : ''}`);
    } else if (!c.fix && !c.conflict) parts.push('Nothing waiting to send.');
    if (c.fix || c.conflict) tone = 'warn';
    strip.textContent = parts.join(' ');
    strip.dataset.tone = tone;
    return c;
  }

  // ---------- Sending ----------

  // Lets Android send in the background when signal returns, even if the
  // app has been closed. Other phones send next time the app is open.
  async function askBackgroundSync() {
    try {
      const c = await S.counts();
      if (!c.waiting && !c.photos) return;
      const reg = await navigator.serviceWorker.ready;
      if (reg.sync) await reg.sync.register('field-sync');
    } catch (e) { /* this browser has no background sync */ }
  }

  // Sends what is waiting, then refreshes the saved lists. Runs on open,
  // when signal returns, when staff come back to the app, after every save
  // and on a timer. Safe to call at any time.
  async function sync() {
    if (sending) { sendAgain = true; return; }
    if (!navigator.onLine) { await paint(); return; }
    sending = true;
    const before = await S.counts();
    if (before.waiting || before.photos) await showStrip('Sending…');
    try {
      const result = await S.syncAll({ lists: true });
      unreachable = result.offline;
      showNet();
      if (result.signin) signedIn = false;
      else if (result.me) signedIn = true;
      // Something is still waiting: ask the browser to try in the background too.
      if (result.offline || result.server) askBackgroundSync();
    } catch (e) {
      // Nothing is lost; the next try picks up where this stopped.
    }
    sending = false;
    asked = true;
    await loadLists();
    await paint();
    await toSignInIfNeeded();
    if (sendAgain) { sendAgain = false; sync(); }
  }

  // A phone that is signed out and holds nothing unsent has nothing to show:
  // go to the sign-in page. A phone with unsent reports stays here, so staff
  // can see they are safe. Never while a form is open, and never offline.
  async function toSignInIfNeeded() {
    if (signedIn !== false || editing || unreachable || !navigator.onLine) return;
    const c = await S.counts();
    if (c.waiting || c.photos || c.fix || c.conflict) return;
    // Why: if the server and the phone ever disagree about the sign-in, do
    // not bounce between the two pages for ever.
    try {
      const last = Number(sessionStorage.getItem('srca-field-bounce') || 0);
      if (Date.now() - last < 15000) return;
      sessionStorage.setItem('srca-field-bounce', String(Date.now()));
    } catch (e) { /* private mode */ }
    location.replace('/field/login');
  }

  // Sign out: send what can be sent, say what is left, then end the sign-in.
  // Saved reports and photos stay on the phone (Megan, 2 Dec 2026): nothing a
  // staff member recorded is ever deleted by signing out. Anything unsent
  // goes the next time someone signs in on this phone.
  async function signOut() {
    let c = await S.counts();
    if (navigator.onLine && (c.waiting || c.photos)) {
      await showStrip('Sending your reports before you sign out…');
      try { await S.syncAll(); } catch (e) { /* counted below */ }
      c = await S.counts();
    }
    const left = c.waiting + c.fix + c.conflict + (c.photos ? 1 : 0);
    const warning = left
      ? `Some reports or photos have not been sent yet. They stay on this phone and send the next time someone signs in here. Sign out?`
      : 'Sign out? Everything has been sent.';
    if (!confirm(warning)) { await paint(); return; }
    await S.signOut();
    signedIn = false;
    // Why: The sign-in page needs signal. A phone with unsent work stays in the app, so staff can see it is still saved.
    location.replace(navigator.onLine && !left ? '/field/login' : '/field/');
  }

  // The lists the forms need, from the phone's own copy. They are refreshed
  // from the server at the end of every send (store.js).
  async function loadLists() {
    [projects, people, workers, me] = await Promise.all([S.getMeta('projects'), S.allPeople(), S.allWorkers(), S.getMeta('me')]);
    projects = projects || [];
    people.sort((a, b) => personName(a).localeCompare(personName(b)));
    workers.sort((a, b) => a.full_name.localeCompare(b.full_name));
    $('who').textContent = me && me.name ? `Signed in as ${me.name}.` : '';
    if (editing) { fillProjects(); renderPeople(); fillWorkerSelects(); showRecordedBy(); }
  }

  // ---------- Home, saved list and the "Saved" screen ----------

  // One line that says what a report holds.
  function summaryOf(d) {
    if (!d.record_type) return OLD_LABELS[d.entry_type] || 'Report';
    if (d.record_type === 'visit') return `Project visit · ${STATUS_WORDS[d.visit_status] || ''}${d.monthly ? ' · monthly numbers' : ''}`;
    if (d.record_type === 'business') {
      const costs = (d.materials || []).length + (d.wages || []).length > 0;
      return ['Business', d.monthly ? 'monthly numbers' : '', costs ? money(d.amount) : ''].filter(Boolean).join(' · ');
    }
    const who = d.served_mode === 'named' ? plural((d.people || []).length, 'person', 'people') : `about ${plural(d.headcount, 'person', 'people')}`;
    return `People served · ${who} · ${d.activity_kind === 'funded' ? money(d.amount) : 'service'}`;
  }

  // A report with its photos and where it is in sending.
  async function withStatus(entry) {
    const photos = await S.photosFor(entry.entry_id);
    return { entry, photos, status: S.statusOf(entry, photos) };
  }

  // Why a report or its photos have not gone yet, in one short line.
  function reasonFor({ entry, photos }) {
    if (entry.state === 'conflict') return 'The office has a different version. Open this and choose.';
    const left = photos.filter((p) => p.state === 'waiting').length;
    // The report itself, or the change staff chose to keep, has still to go.
    const report = entry.state === 'waiting' || entry.state === 'correction';
    if (!report && !left) return '';
    const what = report ? '' : `${plural(left, 'photo', 'photos')} still to send. `;
    if (!navigator.onLine || unreachable) return `${what}No signal. ${report ? 'It sends' : 'They send'} when signal returns.`;
    if (signedIn === false) return `${what}Sign in to send.`;
    return `${what}${report ? 'It sends by itself.' : 'They send by themselves.'}`;
  }

  // One row of a list. `why` adds the reason line (the To send screen).
  function rowFor(item, why) {
    const { entry, photos, status } = item;
    const d = entry.data;
    const li = el('li');
    // Only a report still on this phone can be opened and changed.
    const open = (entry.state === 'waiting' || entry.state === 'fix') && d.record_type;
    // Two versions: it opens the screen where staff choose which to keep.
    const choose = entry.state === 'conflict';
    const row = el(open || choose ? 'a' : 'div', 'report');
    if (open) row.href = `#/edit/${entry.entry_id}`;
    if (choose) row.href = `#/choose/${entry.entry_id}`;
    const thumb = (photos.find((p) => p.thumb) || {}).thumb;
    if (thumb) {
      const img = el('img');
      img.src = thumb;
      img.alt = '';
      img.width = 56;
      img.height = 56;
      row.append(img);
    } else row.classList.add('plain');
    const body = el('span', 'report-body');
    body.append(el('strong', '', (project(d.project_id) || {}).name || 'Project'));
    body.append(el('span', 'muted', `${summaryOf(d)} · ${shortDate(d.entry_date)}${photos.length ? ` · ${plural(photos.length, 'photo', 'photos')}` : ''}`));
    if (entry.error && entry.state === 'fix') body.append(el('span', 'report-error', entry.error));
    const failed = photos.find((p) => p.state === 'failed');
    if (failed && entry.state === 'sent') body.append(el('span', 'report-error', failed.error || 'A photo could not be sent.'));
    const reason = why ? reasonFor(item) : '';
    if (reason) body.append(el('span', 'report-why', reason));
    row.append(body);
    row.append(el('span', `tag tag-${status.key}`, status.label));
    li.append(row);
    // A refused report from the old app cannot be opened in the new form.
    // Let staff clear it, or it would sit here for ever.
    if (entry.state === 'fix' && !d.record_type) {
      const remove = el('button', 'link danger', 'Delete this report');
      remove.type = 'button';
      remove.addEventListener('click', async () => {
        if (!confirm('Delete this report from the phone? It has not been sent.')) return;
        await S.deleteEntry(entry.entry_id);
        paint();
      });
      li.append(remove);
    }
    return li;
  }

  // The screen after Save. It says where the report is now, so staff know
  // whether it reached the office or is still waiting on the phone.
  async function showDone(entryId) {
    const entry = await S.getEntry(entryId);
    if (!entry) { location.hash = '#/'; return; }
    const words = {
      sent: ['Sent to the office', 'It is waiting for review.'],
      fix: ['This report needs a fix', 'Open it below, change it and save again.'],
      conflict: ['Two versions of this report', 'The office has a different version. Open it below and choose which to keep.'],
      correction: ['Your choice is saved', 'It goes to the office by itself when there is signal. The office checks it first.'],
    }[entry.state] || ['Saved on this phone', 'It sends by itself when there is signal.'];
    $('done-title').textContent = words[0];
    $('done-text').textContent = words[1];
    $('done-report').replaceChildren(rowFor(await withStatus(entry)));
    const type = entry.data.record_type;
    $('done-again').href = type === 'served' ? '#/served' : type === 'business' ? '#/business' : '#/visit';
    $('done-again').textContent = type === 'served' ? 'Record more people served' : type === 'business' ? 'Add another business record' : 'Record another visit';
  }

  // Redraws whatever screen is showing from what the phone holds now.
  async function paint() {
    if (!editing) {
      const entries = (await S.allEntries()).sort((a, b) => b.saved_at.localeCompare(a.saved_at));
      const items = await Promise.all(entries.map(withStatus));
      // To send: anything the phone has not finished sending, photos included.
      // My entries: every report the office has.
      const unsent = items.filter((x) => x.status.key !== 'sent');
      const sent = items.filter((x) => x.entry.state === 'sent');
      $('to-send').replaceChildren(...unsent.map((x) => rowFor(x, true)));
      $('reports').replaceChildren(...sent.map((x) => rowFor(x)));
      $('recent').replaceChildren(...items.slice(0, 3).map((x) => rowFor(x)));
      $('empty').hidden = entries.length > 0;
      $('send-empty').hidden = unsent.length > 0;
      $('entries-empty').hidden = sent.length > 0;
      $('entries-note').hidden = sent.length === 0;
      $('send-count').hidden = unsent.length === 0;
      $('send-count').textContent = unsent.length;
      $('tab-send').setAttribute('aria-label', unsent.length ? `To send, ${unsent.length} waiting` : 'To send');
      // Business only appears when the phone's project list has a business.
      $('home-business').hidden = !projects.some(isBusiness);
      const done = location.hash.match(/^#\/done\/([0-9a-f-]{36})$/);
      if (done) await showDone(done[1]);
    }
    const c = await showStrip();
    // Why: straight after sign-in the phone has not yet heard who is signed
    // in. Do not tell them to sign in while it is still asking.
    const unknown = signedIn === null && !me;
    const noSignal = !navigator.onLine || unreachable;
    showNet();
    const out = signedIn === false || (unknown && (asked || !navigator.onLine));
    $('signin').hidden = !out;
    // The sign-in page is not kept on the phone, so with no signal the button
    // would only open the browser's error page.
    const link = $('signin-link');
    if (link) link.hidden = noSignal;
    $('signin-text').textContent = noSignal ? 'Signing in needs signal. Your reports stay saved on this phone.'
      : c.waiting || c.photos ? 'Sign in to send your saved reports. They stay on this phone until then.' : 'Sign in to record visits and people served.';
    $('signout').hidden = out || unknown;
    $('save-hint').textContent = navigator.onLine ? 'It is saved on this phone and sent to the office right away.' : 'No signal: it is saved on this phone and sends by itself later.';
  }

  // ---------- The form ----------

  // One list from A to Z. The pillar is not shown: it only decides which
  // questions follow. A search box only earns its place once the list is long.
  function fillProjects() {
    const select = $('project_id');
    const current = select.value;
    const long = projects.length > 12;
    $('project-find').hidden = !long;
    const find = long ? $('project-find').value.trim().toLowerCase() : '';
    const label = (p) => (p.province ? `${p.name} (${p.province})` : p.name);
    // A Business record lists businesses only.
    const offered = editing && editing.type === 'business' ? projects.filter(isBusiness) : projects;
    const shown = offered
      // The chosen project stays in the list whatever is typed.
      .filter((p) => !find || String(p.project_id) === current || label(p).toLowerCase().includes(find))
      .sort((x, y) => x.name.localeCompare(y.name));
    select.replaceChildren(option('', find ? `Choose a project (${shown.length} found)` : 'Choose a project'));
    shown.forEach((p) => select.append(option(p.project_id, label(p))));
    select.value = current;
    // Not while the first lists are still on their way.
    $('project-hint').hidden = projects.length > 0 || (!asked && navigator.onLine);
  }

  // The last six months, newest first. Early in a month staff are usually
  // reporting the month that just ended, so that one is chosen for them.
  function fillMonths(chosen) {
    const select = $('m-month');
    const now = new Date();
    select.replaceChildren();
    for (let back = 0; back < 6; back += 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
      select.append(option(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })));
    }
    // A saved report older than six months keeps its own month in the list, so opening it does not change the month.
    if (chosen && ![...select.options].some((o) => o.value === chosen)) select.append(option(chosen, chosen));
    select.value = chosen || select.options[now.getDate() <= 15 ? 1 : 0].value;
  }

  // Shows only the parts of the form that fit the record, the project and
  // the answers so far.
  function refreshForm() {
    const type = editing.type;
    const p = project($('project_id').value);
    const business = type === 'business';
    form.querySelectorAll('[data-for="visit"], [data-for="served"]').forEach((n) => { n.hidden = n.dataset.for !== type; });
    $('named').hidden = radio('served_mode') !== 'named';
    $('headcount-box').hidden = radio('served_mode') !== 'headcount';
    const school = Boolean(p) && isEducation(p);
    // People Served can spend money only on school fees and supplies. On any
    // other project it records a service, so there is nothing to choose.
    const noMoney = type === 'served' && Boolean(p) && !school;
    if (noMoney && radio('activity_kind') !== 'service') form.elements.activity_kind.value = 'service';
    $('activity').hidden = noMoney;
    // Monthly numbers are only for a business, on a Business record (or a
    // visit saved with them before Business records existed).
    $('monthly').hidden = !(p && isBusiness(p) && (business || (type === 'visit' && editing.legacyMonthly)));
    $('monthly-fields').hidden = radio('monthly_on') !== '1';
    const funded = type === 'served' && radio('activity_kind') === 'funded';
    // A Business record shows its costs once a business is chosen.
    $('funded').hidden = !funded && !(business && p);
    $('funded-choose').hidden = Boolean(p);
    $('funded-edu').hidden = !p || !funded || !school;
    $('funded-other').hidden = !p || !business;
    $('spent').hidden = !p;
    $('note-box').hidden = business;
    $('story-box').hidden = business;
    $('story').hidden = business || !$('story-on').checked;
    $('note-label').textContent = type === 'visit' ? 'Update: what did you see, what has changed?'
      : !funded ? 'Describe the activity' : 'What was done? (optional)';
    showTotals();
  }

  // Totals add themselves up as staff type, the same way the server will:
  // each line rounded to cents, then added.
  function readRows(list) {
    return [...list.children].map((li) => {
      const row = { id: li.dataset.id, li };
      li.querySelectorAll('[data-k]').forEach((input) => { row[input.dataset.k] = input.value.trim(); });
      return row;
    });
  }
  function totals() {
    let materials = 0;
    readRows($('materials')).forEach((r) => {
      const line = round2((round2(num(r.quantity)) || 0) * (round2(num(r.unit_price)) || 0));
      r.li.querySelector('[data-line]').textContent = `Line total ${money(line)}`;
      materials += line;
    });
    const wages = readRows($('wages')).reduce((sum, r) => sum + (round2(num(r.amount)) || 0), 0);
    return { materials: round2(materials), wages: round2(wages) };
  }
  function showTotals() {
    const t = totals();
    const p = project($('project_id').value);
    $('materials-total').textContent = money(t.materials);
    $('wages-total').textContent = money(t.wages);
    // A Business record adds up its costs and wages. A People Served record has one amount typed in.
    $('spent-total').textContent = money(editing && editing.type === 'business' ? round2(t.materials + t.wages) : num($('amount').value) || 0);
  }

  // Gives a row from a template its own ids, so each label points at its input.
  function wireRow(node, id) {
    node.dataset.id = id;
    node.querySelectorAll('[data-k]').forEach((input) => { input.id = `${input.dataset.k}-${id}`; });
    node.querySelectorAll('label[data-for]').forEach((label) => { label.htmlFor = `${label.dataset.for}-${id}`; });
    node.querySelector('[data-remove]').addEventListener('click', () => { node.remove(); showTotals(); });
  }

  // Why the id is made on the phone: there may be no signal to ask the server
  // for one, and a row sent twice keeps the same id, so it is not stored twice.
  function addMaterial(row) {
    if ($('materials').children.length >= MAX_ROWS) return;
    const node = $('material-template').content.firstElementChild.cloneNode(true);
    wireRow(node, (row && row.material_id) || crypto.randomUUID());
    if (row) ['item', 'quantity', 'unit_price'].forEach((k) => { node.querySelector(`[data-k="${k}"]`).value = row[k]; });
    $('materials').append(node);
    if (!row) node.querySelector('input').focus();
  }

  // The worker picker for one wages row. Its last option opens the box for adding a new worker.
  function workerOptions(select) {
    const current = select.value;
    select.replaceChildren(option('', 'Choose a worker'));
    workers.forEach((w) => select.append(option(w.worker_id, w.full_name)));
    select.append(option('__new', 'Add a new worker…'));
    select.value = current;
  }
  const fillWorkerSelects = () => $('wages').querySelectorAll('select').forEach(workerOptions);

  // One wages row. As with materials, its ID is made on the phone so a repeat send is not stored twice.
  function addWage(row) {
    if ($('wages').children.length >= MAX_ROWS) return;
    const node = $('wage-template').content.firstElementChild.cloneNode(true);
    wireRow(node, (row && row.wage_id) || crypto.randomUUID());
    const select = node.querySelector('select');
    workerOptions(select);
    if (row) {
      // A worker the phone no longer lists (signed out since) keeps their place on the report.
      if (!byId(workers, 'worker_id', row.worker_id)) select.insertBefore(option(row.worker_id, 'Worker on this report'), select.lastChild);
      ['worker_id', 'hours', 'amount'].forEach((k) => { node.querySelector(`[data-k="${k}"]`).value = row[k]; });
    }
    select.addEventListener('change', () => {
      if (select.value !== '__new') return;
      select.value = '';
      editing.wageRow = select;
      $('worker-new').hidden = false;
      $('nw-error').hidden = true;
      $('nw-name').value = '';
      $('nw-name').focus();
    });
    $('wages').append(node);
    if (!row) select.focus();
  }

  // Workers are kept on the phone so the next report can pick them, and sent
  // to the server with the first report that pays them.
  async function saveWorker() {
    const name = $('nw-name').value.trim();
    if (!name) { $('nw-error').textContent = 'Write the worker\'s full name.'; $('nw-error').hidden = false; return; }
    const worker = { worker_id: crypto.randomUUID(), full_name: name };
    await S.addWorker(worker);
    workers.push(worker);
    workers.sort((a, b) => a.full_name.localeCompare(b.full_name));
    fillWorkerSelects();
    if (editing.wageRow) { editing.wageRow.value = worker.worker_id; editing.wageRow.focus(); }
    $('worker-new').hidden = true;
  }

  // The people on this report as removable chips, and the picker with
  // everyone else on the saved list.
  function renderPeople() {
    const chips = $('chips');
    chips.replaceChildren();
    editing.people.forEach((id) => {
      const p = byId(people, 'person_id', id);
      // Signed out since this was saved: the name left the phone, the person stays on the report.
      const name = p ? personName(p) : 'Person on this report';
      const li = el('li', 'chip', name);
      const remove = el('button', '', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${name}`);
      remove.addEventListener('click', () => { editing.people = editing.people.filter((x) => x !== id); renderPeople(); });
      li.append(remove);
      chips.append(li);
    });
    // A search box only earns its place once the list is long.
    const long = people.length > 12;
    $('person-find').hidden = !long;
    $('person-find-label').hidden = !long;
    const find = long ? $('person-find').value.trim().toLowerCase() : '';
    const pick = $('person-pick');
    pick.replaceChildren(option('', editing.people.length ? 'Add another person…' : 'Choose a person…'));
    people.filter((p) => !editing.people.includes(p.person_id) && (!find || personName(p).toLowerCase().includes(find)))
      .forEach((p) => pick.append(option(p.person_id, `${personName(p)} (${p.age_group})`)));
    pick.append(option('__new', 'Add a new person…'));
  }

  // A new person is asked for consent here, once. After that they are on the
  // saved list and can be picked on any report.
  async function savePerson() {
    const first = $('np-first').value.trim();
    const family = $('np-family').value.trim();
    const age = radio('np-age');
    const consent = $('np-consent').value.trim();
    const problem = !first || !family ? 'Write their first name and their family or village name.'
      : !age ? 'Choose child or adult.'
        : !consent ? 'Write who agreed to their name being recorded.' : '';
    if (problem) { $('np-error').textContent = problem; $('np-error').hidden = false; return; }
    const person = { person_id: crypto.randomUUID(), first_name: first, family_name: family, age_group: age, consent_by: consent, consent_at: today() };
    await S.addPerson(person);
    people.push(person);
    people.sort((a, b) => personName(a).localeCompare(personName(b)));
    editing.people.push(person.person_id);
    $('person-new').hidden = true;
    renderPeople();
    $('person-pick').focus();
  }

  // Why cleared each time: the last person's name and consent line must never
  // carry over to the next person.
  function openPersonPanel() {
    ['np-first', 'np-family', 'np-consent'].forEach((id) => { $(id).value = ''; });
    form.elements['np-age'].forEach((r) => { r.checked = false; });
    $('np-error').hidden = true;
    $('person-new').hidden = false;
    $('np-first').focus();
  }

  // Shows the GPS position (and its accuracy) if staff added one.
  function showPlace() {
    const place = editing.place;
    $('place-text').textContent = place ? `Added: ${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)}${place.accuracy ? ` (within ${Math.round(place.accuracy)} m)` : ''}` : 'Not added.';
    $('place-add').textContent = place ? 'Update location' : 'Add my location';
    $('place-clear').hidden = !place;
    // The text box is for when GPS could not be read. It stays once used.
    $('place-typed').hidden = !(editing.placeFailed || $('place_text').value.trim());
  }

  // A record holds at most one receipt, so the page shows either its preview or the button to add one.
  function showReceipt() {
    $('receipt').hidden = !editing.receipt;
    $('receipt-add').hidden = Boolean(editing.receipt);
    if (editing.receipt) $('receipt-img').src = editing.receipt.thumb;
  }

  // Tells staff whose name the report will be saved under.
  function showRecordedBy() {
    $('recorded-by').textContent = me && me.name ? `Recorded by you, ${me.name}.` : '';
  }

  // One row per photo: the preview, 'shows people', and the consent details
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
    const show = () => {
      node.querySelector('[data-consent]').hidden = !node.querySelector('[data-field="shows_people"]').checked;
      node.querySelector('[data-guardian]').hidden = !node.querySelector('[data-field="children"]').checked;
    };
    node.addEventListener('change', show);
    show();
    node.querySelector('[data-remove]').addEventListener('click', () => {
      editing.photos = editing.photos.filter((p) => p.photo_id !== id);
      // Why remembered, not deleted now: the photo leaves the phone only when Save is pressed, so leaving the form keeps the saved report whole.
      editing.removed.push(id);
      node.remove();
      $('photo-input').disabled = false;
    });
    $('photo-list').append(node);
    $('photo-input').disabled = editing.photos.length >= MAX_PHOTOS;
  }

  // Opens the form for a new record (type) or one still on this phone (entryId).
  // A report already sent cannot be changed here.
  async function openForm(type, entryId) {
    let entry;
    let photos = [];
    if (entryId) {
      entry = await S.getEntry(entryId);
      if (!entry || !['waiting', 'fix'].includes(entry.state) || !entry.data.record_type) { location.hash = '#/'; return; }
      photos = await S.photosFor(entryId);
    } else {
      entry = { entry_id: crypto.randomUUID(), state: 'waiting', data: { record_type: type, entry_date: today() } };
    }
    const d = entry.data;
    editing = {
      entry,
      type: d.record_type,
      photos: photos.filter((p) => p.kind !== 'receipt'),
      receipt: photos.find((p) => p.kind === 'receipt') || null,
      removed: [],
      people: [...(d.people || [])],
      place: d.latitude != null ? { latitude: d.latitude, longitude: d.longitude, accuracy: d.accuracy } : null,
      wageRow: null,
      // A visit saved with monthly numbers before Business records existed keeps them.
      legacyMonthly: d.record_type === 'visit' && Boolean(d.monthly),
    };
    form.reset();
    ['errors', 'person-new', 'worker-new'].forEach((id) => { $(id).hidden = true; });
    ['photo-list', 'materials', 'wages'].forEach((id) => $(id).replaceChildren());
    $('form-title').textContent = { visit: 'Visit a project', served: 'Serve people', business: 'Business' }[editing.type];
    $('delete').hidden = !entryId;
    $('person-find').value = '';
    $('project-find').value = '';

    fillProjects();
    // A new record starts on the project staff used last: most days are spent at one place.
    const lastProject = entryId ? null : await S.getMeta('last_project_id');
    $('project_id').value = d.project_id || (project(lastProject) ? lastProject : '');
    $('entry_date').value = d.entry_date;
    $('note').value = d.note || '';
    $('extra_note').value = d.extra_note || '';
    $('place_text').value = d.place_text || '';
    form.elements.visit_status.value = d.visit_status || '';
    form.elements.served_mode.value = d.served_mode || 'named';
    form.elements.activity_kind.value = d.activity_kind || 'service';
    form.elements.spending_type.value = d.spending_type || '';
    form.elements.monthly_on.value = d.monthly ? '1' : '0';
    fillMonths(d.monthly && d.monthly.month);
    if (d.monthly) { $('m-workers').value = d.monthly.workers; $('m-hours').value = d.monthly.hours; $('m-in').value = d.monthly.money_in; $('m-out').value = d.monthly.money_out; }
    if (d.headcount != null) $('headcount').value = d.headcount;
    if (d.spending_type && d.amount != null) $('amount').value = d.amount;
    (d.materials || []).forEach(addMaterial);
    (d.wages || []).forEach(addWage);
    $('story-on').checked = Boolean(d.story);
    if (d.story) { $('story-title').value = d.story.title; $('story-text').value = d.story.text; $('story-consent').value = d.story.consent_by || ''; }

    editing.photos.forEach(addPhotoRow);
    renderPeople();
    showPlace();
    showReceipt();
    showRecordedBy();
    refreshForm();
    showView('form');
    await showStrip();
    // Why no look-behind in the split: iPhones before iOS 16.4 cannot read
    // one, and the whole app would fail to start.
    if (entry.state === 'fix' && entry.error) showErrors(entry.error.replace(/\.\s+/g, '.\n').split('\n'), 'This report needs a fix:');
  }

  // Lists problems at the top of the form and moves focus there, so the
  // person (and a screen reader) knows what to fix.
  function showErrors(messages, heading) {
    const box = $('errors');
    box.replaceChildren(el('p', '', heading || 'Fix this before saving:'));
    const ul = el('ul');
    messages.forEach((m) => ul.append(el('li', '', m)));
    box.append(ul);
    box.hidden = false;
    box.focus();
  }

  // Reads the form into the report the server expects (docs/FIELD_APP_V2.md,
  // section C) and checks it by the same rules, so problems show while staff
  // can still fix them in the field. Only the parts that belong to this kind
  // of record are kept.
  function readForm() {
    const errors = [];
    const type = editing.type;
    const p = project($('project_id').value);
    const date = $('entry_date').value;
    const note = $('note').value.trim();
    if (!p) errors.push('Choose a project.');
    if (!date) errors.push('Enter the date.');
    else if (date > today()) errors.push('The date cannot be in the future.');
    // A year before 2020 is a mistyped date. The server refuses it too (services/fieldEntries.js).
    else if (date < '2020-01-01') errors.push('Check the date.');

    const data = { entry_id: editing.entry.entry_id, record_type: type, project_id: p ? p.project_id : null, entry_date: date, note, extra_note: $('extra_note').value.trim() };
    // A Business record has no public update.
    if (type === 'business') delete data.note;
    if (editing.place) Object.assign(data, editing.place);
    const typedPlace = $('place_text').value.trim();
    // A typed place counts only while its box is showing, so text in a hidden box is never sent.
    if (typedPlace && !$('place-typed').hidden) data.place_text = typedPlace;
    const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
    const amountOk = (v) => Number.isFinite(v) && v >= 0 && v <= MAX_MONEY;

    const readMonthly = () => {
      if (!p || $('monthly').hidden || radio('monthly_on') !== '1') return;
      const m = { month: $('m-month').value, workers: num($('m-workers').value), hours: num($('m-hours').value), money_in: round2(num($('m-in').value)), money_out: round2(num($('m-out').value)) };
      if ([m.workers, m.hours, m.money_in, m.money_out].some(Number.isNaN)) errors.push('Fill in all four monthly numbers, or choose "Not now".');
      else if (!whole(m.workers, 10000) || !whole(m.hours, 1000000) || !amountOk(m.money_in) || !amountOk(m.money_out)) errors.push('One of the monthly numbers looks wrong. Workers and hours are whole numbers.');
      data.monthly = m;
    };

    if (type === 'visit') {
      data.visit_status = radio('visit_status');
      if (!data.visit_status) errors.push('Choose how the project is going.');
      if (!note) errors.push('Write a short update about the visit.');
      readMonthly();
    } else if (type === 'business') {
      if (p && !isBusiness(p)) errors.push('Choose a business.');
      readMonthly();
      data.materials = readRows($('materials')).map((r) => ({ material_id: r.id, item: r.item, quantity: round2(num(r.quantity)), unit_price: round2(num(r.unit_price)) }));
      data.wages = readRows($('wages')).map((r) => ({ wage_id: r.id, worker_id: r.worker_id, hours: round2(num(r.hours)), amount: round2(num(r.amount)) }));
      if (!data.monthly && !data.materials.length && !data.wages.length) errors.push('Add the monthly numbers or at least one cost.');
      if (data.materials.some((r) => !r.item || !(r.quantity > 0) || r.quantity > 1000000 || !amountOk(r.unit_price))) errors.push('Finish every cost row, or remove it.');
      if (data.wages.some((r) => !r.worker_id || !(r.hours > 0) || r.hours > 10000 || !amountOk(r.amount))) errors.push('Finish every wages row, or remove it.');
      // The server works the total out again; this copy is for the list on the phone.
      const t = totals();
      data.amount = round2(t.materials + t.wages);
      if (data.amount > MAX_MONEY) errors.push('The total is too large. Check the amounts.');
    } else {
      data.served_mode = radio('served_mode');
      if (data.served_mode === 'named') {
        data.people = [...editing.people];
        if (!data.people.length) errors.push('Choose at least one person, or switch to Headcount only.');
        if (data.people.length > MAX_PEOPLE) errors.push(`A report can name up to ${MAX_PEOPLE} people. Save this one and start another.`);
      } else {
        data.headcount = num($('headcount').value);
        if (!Number.isInteger(data.headcount) || data.headcount < 1 || data.headcount > 100000) errors.push('Enter how many people, as a whole number.');
      }
      data.activity_kind = radio('activity_kind');
      if (data.activity_kind === 'service') {
        if (!note) errors.push('Describe the activity.');
      } else if (p && isEducation(p)) {
        data.spending_type = radio('spending_type');
        data.amount = round2(num($('amount').value));
        if (!data.spending_type) errors.push('Choose what the money was for.');
        if (!(data.amount > 0) || data.amount > MAX_MONEY) errors.push('Enter the amount.');
      } else if (p) {
        errors.push(isBusiness(p) ? 'Money spent here can only be school fees or supplies. Record business costs on a Business record.' : 'Money spent can only be school fees or supplies, on an Education project.');
      }
    }

    if ($('story-on').checked && type !== 'business') {
      const old = editing.entry.data.story;
      data.story = { story_id: (old && old.story_id) || crypto.randomUUID(), title: $('story-title').value.trim(), text: $('story-text').value.trim(), consent_by: $('story-consent').value.trim() };
      if (!data.story.title) errors.push('Give the story a title.');
      if (!data.story.text) errors.push('Write the story.');
    }
    return { data, errors };
  }

  // Collects each photo's consent answers and checks them before the report is saved.
  function readPhotos() {
    const errors = [];
    const photos = editing.photos.map((photo) => {
      const row = document.querySelector(`.photo[data-id="${photo.photo_id}"]`);
      const get = (k) => row.querySelector(`[data-field="${k}"]`);
      const next = { ...photo, kind: 'photo', shows_people: get('shows_people').checked, consent_by: get('consent_by').value.trim(), children: get('children').checked, guardian: get('guardian').value.trim() };
      if (next.children && next.consent_by && !next.guardian) errors.push('A photo with children needs the parent or guardian who gave permission.');
      return next;
    });
    // The same message for several photos is shown once.
    return { photos, errors: [...new Set(errors)] };
  }

  // Any changed answer redraws the form, because later questions depend on earlier ones. The name picker adds a person instead.
  form.addEventListener('change', (e) => {
    if (e.target.id === 'person-pick') {
      const id = e.target.value;
      if (id === '__new') openPersonPanel();
      else if (id) editing.people.push(id);
      renderPeople();
      return;
    }
    refreshForm();
  });
  form.addEventListener('input', (e) => {
    // Something was typed: a tab at the bottom now asks before leaving.
    if (editing && e.target.id !== 'person-find' && e.target.id !== 'project-find') editing.touched = true;
    if (e.target.id === 'person-find') renderPeople();
    else if (e.target.id === 'project-find') fillProjects();
    else if (e.target.closest('.row') || e.target.id === 'amount') showTotals();
  });

  // Save: check, store on the phone, then try to send. The report is safe once
  // it is stored, whether or not the send works.
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { data, errors } = readForm();
    const photoCheck = readPhotos();
    const problems = [...errors, ...photoCheck.errors];
    if (problems.length) return showErrors(problems);

    const old = editing.entry;
    // Why look again: the report may be on its way this moment. A new report
    // is not on the phone yet, so none is fine.
    if (S.sendingId === old.entry_id) return showErrors(['This report is being sent right now. Wait a moment, then press Save again.'], 'Not saved yet:');
    // If it was sent while the form was open, the change is still saved. The
    // next send finds that the office has the first version, and the phone
    // then asks which one to keep (the "Two versions" screen). Nothing the
    // office has is overwritten.
    const entry = { entry_id: old.entry_id, data, state: 'waiting', error: null, saved_at: old.saved_at || new Date().toISOString(), sent_at: null };
    // Why the first save time: recorded_at says when the work was written down, not when it was last edited.
    data.recorded_at = entry.saved_at;
    // Who was signed in when this was saved. The server records it as the
    // person who did the work, even if another sign-in sends it later.
    const staffId = (me && me.staff_user_id) || old.staff_user_id;
    if (staffId) entry.staff_user_id = staffId;

    const photos = photoCheck.photos;
    // A receipt only belongs to a record where money was spent.
    const spent = data.activity_kind === 'funded' || (data.record_type === 'business' && (data.materials.length || data.wages.length));
    if (editing.receipt && spent) photos.push(editing.receipt);
    else if (editing.receipt) editing.removed.push(editing.receipt.photo_id);

    await S.saveEntry(entry, photos, editing.removed);
    await S.setMeta('last_project_id', data.project_id);
    // Ask the phone not to clear saved reports when it is low on space.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    editing = null;
    location.hash = `#/done/${entry.entry_id}`;
    askBackgroundSync();
    sync();
  });

  // Why checked again here: only a report still on this phone can be deleted.
  // Once the office has it, the office's copy is the record.
  $('delete').addEventListener('click', async () => {
    if (!editing) return;
    const id = editing.entry.entry_id;
    const stored = await S.getEntry(id);
    if (S.sendingId === id || (stored && !['waiting', 'fix'].includes(stored.state))) return showErrors(['This report was already sent to the office. It cannot be deleted here.'], 'Not deleted:');
    if (!confirm('Delete this report from the phone? It has not been sent.')) return;
    await S.deleteEntry(id);
    editing = null;
    location.hash = '#/';
  });

  // Enter (the keyboard's Go key) in a one-line box must never save the
  // report; only the Save button does. In the new-person and new-worker boxes
  // it adds that person. Text areas keep their new lines.
  form.addEventListener('keydown', (e) => {
    // isComposing: an Enter that only confirms a word on the on-screen keyboard is left alone.
    if ((e.key !== 'Enter' && e.keyCode !== 13) || e.isComposing) return;
    if (e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    if (e.target.closest('#person-new')) savePerson();
    else if (e.target.closest('#worker-new')) saveWorker();
  });

  $('material-add').addEventListener('click', () => addMaterial(null));
  $('wage-add').addEventListener('click', () => addWage(null));
  $('nw-save').addEventListener('click', saveWorker);
  $('nw-cancel').addEventListener('click', () => { $('worker-new').hidden = true; });
  $('np-save').addEventListener('click', savePerson);
  $('np-cancel').addEventListener('click', () => { $('person-new').hidden = true; });

  // GPS could not be read (location off, no fix in time, no GPS at all):
  // one short line, and a box to write the place instead.
  function placeFailed() {
    if (!editing) return;
    editing.placeFailed = true;
    showPlace();
    $('place-text').textContent = 'Your location could not be read. Write where you are.';
    $('place_text').focus();
  }
  $('place-add').addEventListener('click', () => {
    if (!navigator.geolocation) { placeFailed(); return; }
    $('place-text').textContent = 'Finding your location…';
    // GPS works without signal; it only needs a view of the sky.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!editing) return;
        editing.place = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy };
        editing.placeFailed = false;
        showPlace();
      },
      placeFailed,
      // High accuracy asks for GPS itself. Give up after 30 seconds. A position read in the last 2 minutes is accepted.
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 120000 }
    );
  });
  $('place-clear').addEventListener('click', () => { editing.place = null; showPlace(); });

  // Photos are shrunk to 1280 px on the phone (about 200 KB instead of 4 MB)
  // so they send on a weak signal and fit on a low-storage phone. Drawing on
  // a canvas also drops the location and camera data stored in the file.
  async function shrink(file) {
    // Why from-image: a phone stores a photo's rotation as a note in the file. This turns the pixels upright before that note is dropped.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const draw = (max) => {
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas;
    };
    const blob = await new Promise((resolve) => draw(1280).toBlob(resolve, 'image/jpeg', 0.72));
    // The small preview is kept as text, so the lists can still show it after the full photo has left the phone.
    const thumb = draw(160).toDataURL('image/jpeg', 0.6);
    bitmap.close();
    return { blob, thumb };
  }

  // kind is 'photo' or 'receipt'. Every photo starts as not showing people;
  // staff tick the box and give the consent details on the form.
  async function takePhoto(file, kind) {
    const { blob, thumb } = await shrink(file);
    return { photo_id: crypto.randomUUID(), entry_id: editing.entry.entry_id, kind, blob, thumb, state: 'waiting', shows_people: false };
  }

  // Why slice: more photos than the limit are dropped here rather than refused later.
  // A photo that cannot be opened is skipped and the others are kept.
  $('photo-input').addEventListener('change', async (e) => {
    const files = [...e.target.files].slice(0, MAX_PHOTOS - editing.photos.length);
    // Cleared so choosing the same photo again still counts as a change.
    e.target.value = '';
    for (const file of files) {
      try {
        const photo = await takePhoto(file, 'photo');
        editing.photos.push(photo);
        addPhotoRow(photo);
      } catch (err) {
        showErrors(['That photo could not be opened. Try another one.']);
      }
    }
  });

  $('receipt-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      editing.receipt = await takePhoto(file, 'receipt');
      showReceipt();
    } catch (err) {
      showErrors(['That photo could not be opened. Try another one.']);
    }
  });
  $('receipt-remove').addEventListener('click', () => {
    editing.removed.push(editing.receipt.photo_id);
    editing.receipt = null;
    showReceipt();
  });

  // ---------- Two versions ----------

  const ITEM_LABELS = { entry_date: 'Date', visit_status: 'How the project is going', note: 'Update', extra_note: 'Other notes', headcount: 'How many people', amount: 'Amount', monthly: 'Monthly numbers', location: 'Location', place_text: 'Where you were' };
  // One item's value in words staff can compare at a glance.
  function itemWords(key, v) {
    if (key === 'entry_date') return v ? new Date(`${v}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date';
    if (key === 'visit_status') return STATUS_WORDS[v] || 'Not chosen';
    if (key === 'headcount') return plural(v, 'person', 'people');
    if (key === 'amount') return money(v);
    if (key === 'location') return v ? `${v.latitude.toFixed(5)}, ${v.longitude.toFixed(5)}` : 'No location';
    if (key === 'monthly') return `${new Date(`${v.month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}\n${plural(v.workers, 'worker', 'workers')}, ${plural(v.hours, 'hour', 'hours')}\n${money(v.money_in)} in\n${money(v.money_out)} out`;
    return v || 'Nothing written';
  }

  let choosing = null; // the report on the "Two versions" screen

  // Shows each item where the phone's copy and the office's differ, with the
  // two values side by side.
  async function openChoose(entryId) {
    const entry = await S.getEntry(entryId);
    if (!entry || entry.state !== 'conflict' || !entry.office) { location.hash = '#/send'; return; }
    choosing = entry;
    const d = S.diff(entry.data, entry.office);
    // Drawn as a sent report, so the row is not a link back to this same screen. Its status tag is taken off.
    $('choose-report').replaceChildren(rowFor(await withStatus({ ...entry, state: 'sent' })));
    $('choose-report').querySelector('.tag').remove();
    const box = $('choose-fields');
    box.replaceChildren();
    d.fields.forEach((f) => {
      const set = el('fieldset', 'seg pick');
      set.append(el('legend', '', ITEM_LABELS[f.key] || f.key));
      [['mine', 'On this phone', f.mine], ['office', 'At the office', f.office]].forEach(([who, caption, value]) => {
        const label = el('label');
        const input = el('input');
        input.type = 'radio';
        input.name = `pick-${f.key}`;
        input.value = who;
        const span = el('span');
        span.append(el('small', '', caption), el('b', '', itemWords(f.key, value)));
        label.append(input, span);
        set.append(label);
      });
      box.append(set);
    });
    // Parts that differ but cannot be changed from a phone: say so plainly.
    $('choose-other').hidden = d.other.length === 0;
    $('choose-other').textContent = d.other.length ? `Also different: ${d.other.join(', ')}. ${d.other.length === 1 ? 'That' : 'Those'} cannot be changed from the phone, so the office's version stays. Tell the office if it is wrong.` : '';
    $('choose-all').hidden = d.fields.length < 2;
    $('choose-lead').textContent = d.fields.length ? 'The office has this report, and the copy on this phone is different. Nothing is lost. Choose which one to keep.' : 'The office has this report, and the copy on this phone is different. Nothing is lost.';
    $('choose-save').textContent = d.fields.length ? 'Save my choice' : 'Keep the office\'s version';
    $('choose-hint').hidden = d.fields.length === 0;
    $('choose-error').hidden = true;
    showView('choose');
    await showStrip();
    $('choose-title').focus();
  }

  $('choose-all').addEventListener('click', (e) => {
    const who = e.target.dataset.all;
    if (!who) return;
    $('choose-form').querySelectorAll(`input[value="${who}"]`).forEach((input) => { input.checked = true; });
    $('choose-error').hidden = true;
  });

  $('choose-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!choosing) return;
    // Why every item needs an answer: nothing is chosen for staff, so one copy
    // never replaces the other by accident.
    const picks = {};
    S.diff(choosing.data, choosing.office).fields.forEach((f) => { picks[f.key] = ($('choose-form').elements[`pick-${f.key}`] || {}).value || ''; });
    if (Object.values(picks).some((v) => !v)) { $('choose-error').hidden = false; $('choose-error').scrollIntoView({ block: 'center' }); return; }
    const id = choosing.entry_id;
    const state = await S.resolve(id, picks);
    choosing = null;
    // null: it changed under us (sent again in the background). Show the list.
    location.hash = state ? `#/done/${id}` : '#/send';
    askBackgroundSync();
    sync();
  });

  // ---------- Screens and start-up ----------

  const VIEWS = ['home', 'send', 'saved', 'done', 'form', 'choose'];
  // Shows one screen and hides the others. Every screen is already in the page, so this works with no signal.
  function showView(name) {
    view = name;
    VIEWS.forEach((v) => { $(`view-${v}`).hidden = v !== name; });
    // The tab for this screen is marked; a form or the Saved screen marks none.
    ['home', 'send', 'saved'].forEach((v) => {
      if (v === name) $(`tab-${v}`).setAttribute('aria-current', 'page');
      else $(`tab-${v}`).removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
  }

  // A tiny router on the address's #part. It works offline because nothing loads.
  async function route() {
    const hash = location.hash;
    if (hash === '#/visit' || hash === '#/served' || hash === '#/business') return openForm(hash.slice(2), null);
    const edit = hash.match(/^#\/edit\/([0-9a-f-]{36})$/);
    if (edit) return openForm(null, edit[1]);
    editing = null;
    const choose = hash.match(/^#\/choose\/([0-9a-f-]{36})$/);
    if (choose) return openChoose(choose[1]);
    // #/saved is the old address of the list, kept for anyone who has it open.
    showView(/^#\/done\//.test(hash) ? 'done' : hash === '#/send' ? 'send' : hash === '#/entries' || hash === '#/saved' ? 'saved' : 'home');
    await paint();
    if (view === 'done') $('done-title').focus();
  }

  window.addEventListener('hashchange', route);
  // Why: the tabs sit under the thumb while a form is open. A stray tap must
  // not throw away what staff typed.
  document.querySelector('.tabs').addEventListener('click', (e) => {
    if (editing && editing.touched && e.target.closest('a') && !confirm('Leave this report? What you typed is not saved.')) e.preventDefault();
  });
  // Every chance to send is taken: signal coming back, and staff coming
  // back to the app after it sat in the background.
  // Why clear unreachable: the phone says signal is back. The send that
  // follows sets it again if the server still cannot be reached.
  window.addEventListener('online', () => { unreachable = false; showNet(); askBackgroundSync(); sync(); });
  window.addEventListener('offline', () => { showNet(); paint(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  $('signout').addEventListener('click', signOut);

  // Installing. Android Chrome hands us its install prompt; an iPhone has
  // none, so it gets one line that says where to tap. Nothing shows once the
  // app is already on the home screen.
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let installPrompt = null;
  if (!installed && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    $('install-text').textContent = 'To install on iPhone: tap Share, then "Add to Home Screen".';
    $('install-block').hidden = false;
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    // Holds back Chrome's own banner, so the prompt opens only when staff press Install.
    e.preventDefault();
    installPrompt = e;
    $('install-block').hidden = false;
    $('install').hidden = false;
  });
  $('install').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $('install-block').hidden = true;
  });
  window.addEventListener('appinstalled', () => { $('install-block').hidden = true; });

  if ('serviceWorker' in navigator) {
    // Why: after an update the page on screen is still the old one. Reload
    // it once the new files are in place, but never under an open form or
    // while staff are choosing between two versions.
    const hadWorker = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker && !editing && view !== 'choose') location.reload(); });
    // Why updateViaCache none: the browser must fetch sw.js fresh, or it could miss a new version of the app.
    navigator.serviceWorker.register('/field/sw.js', { scope: '/field/', updateViaCache: 'none' }).catch(() => {});
    // The service worker sent something in the background: show it.
    navigator.serviceWorker.addEventListener('message', async (e) => {
      if (!e.data || e.data.type !== 'synced') return;
      if (e.data.result && e.data.result.signin) signedIn = false;
      await loadLists();
      paint();
    });
  }

  // Start-up order: show what the phone already holds first, so the app opens
  // with no signal, and only then try to send.
  (async function start() {
    showNet();
    await loadLists();
    await S.prune();
    await route();
    askBackgroundSync();
    sync();
    // Keep trying every minute while the app is open and something waits.
    setInterval(async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const c = await S.counts();
      if (c.waiting || c.photos) sync();
    }, 60000);
  })();
})();
