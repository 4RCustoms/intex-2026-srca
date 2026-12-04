// Saves and reads the field app's records: a Project Visit, People Served or
// Business record with the people, workers, materials and wages that belong
// to it (docs/FIELD_APP_V2.md, sections C, E and I). The checks themselves are in
// services/fieldEntries.js; this file does the database work.

const db = require('../db/knex');
const { canUseField } = require('./staffAccounts');
const { checkRecord, checkNewPeople, checkNewWorkers, referencedIds, checkCorrection, UUID } = require('./fieldEntries');

// The saved list of people served, for the field app's picker. It carries no
// consent details, and leaves out anyone taken off the list.
function listPeople() {
  return db('people')
    .whereNull('removed_at')
    .select('person_id', 'person_no', 'first_name', 'family_name', 'age_group')
    .orderBy(['first_name', 'family_name']);
}

// Only the IDs of people taken off the list, newest 500. No names.
function listRemovedPeople() {
  return db('people').whereNotNull('removed_at').orderBy('removed_at', 'desc').limit(500).pluck('person_id');
}

// Paid workers, for the wages rows.
function listWorkers() {
  return db('workers').select('worker_id', 'full_name').orderBy('full_name');
}

// People and workers the phone added. IDs already on the server are left as
// they are, so the same list can arrive on many reports. Returns how many
// were really added.
async function insertNames(trx, peopleNew, workersNew, staffUserId) {
  let people = 0;
  let workers = 0;
  if (peopleNew.length) {
    // Why look first: an insert that is skipped still uses up a person
    // number, and gaps in P-0142 numbers look like missing people.
    const have = new Set(await trx('people').whereIn('person_id', peopleNew.map((p) => p.person_id)).pluck('person_id'));
    const fresh = peopleNew.filter((p) => !have.has(p.person_id));
    if (fresh.length) people = (await trx('people').insert(fresh.map((p) => ({ ...p, created_by: staffUserId }))).onConflict('person_id').ignore().returning('person_id')).length;
  }
  if (workersNew.length) workers = (await trx('workers').insert(workersNew.map((w) => ({ ...w, created_by: staffUserId }))).onConflict('worker_id').ignore().returning('worker_id')).length;
  return { people, workers };
}

const today = () => new Date().toISOString().slice(0, 10);
// A real calendar day: 2026-02-31 is not one, and the database would refuse it.
const validDay = (value) => { try { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value; } catch { return false; } };

// The report as the office has it, in the shape the phone keeps reports in
// (the POST body of docs/FIELD_APP_V2.md, section C). The phone compares it
// with its own copy to see whether the two differ.
// Only for a record from the current app (visit, served or business), and only for the account
// that recorded or sent it: anyone else gets null.
async function officeCopy(entryId, staffUserId) {
  // Dates are read as text so the server's time zone cannot move them a day.
  const e = await db('field_entries').where({ entry_id: entryId })
    .first('*', db.raw("to_char(entry_date, 'YYYY-MM-DD') as day"), db.raw("to_char(business_month, 'YYYY-MM') as month"));
  if (!e || !e.record_type || (e.sent_by !== staffUserId && e.recorded_by !== staffUserId)) return null;
  const data = { entry_id: e.entry_id, record_type: e.record_type, project_id: e.project_id, entry_date: e.day, note: e.note || '', extra_note: e.extra_note || '', place_text: e.place_text || '' };
  if (e.latitude !== null && e.longitude !== null) { data.latitude = Number(e.latitude); data.longitude = Number(e.longitude); }
  const monthly = () => ({ month: e.month, workers: e.employees, hours: e.hours_worked, money_in: Number(e.monthly_revenue), money_out: Number(e.monthly_costs) });
  const costRows = async () => {
    data.materials = (await db('entry_materials').where({ entry_id: entryId }).select('material_id', 'item', 'quantity', 'unit_price').orderBy('material_id'))
      .map((m) => ({ ...m, quantity: Number(m.quantity), unit_price: Number(m.unit_price) }));
    data.wages = (await db('entry_wages').where({ entry_id: entryId }).select('wage_id', 'worker_id', 'hours', 'amount').orderBy('wage_id'))
      .map((w) => ({ ...w, hours: Number(w.hours), amount: Number(w.amount) }));
  };
  if (e.record_type === 'visit') {
    data.visit_status = e.visit_status;
    if (e.entry_type === 'business_metrics') data.monthly = monthly();
  } else if (e.record_type === 'business') {
    if (e.entry_type === 'business_metrics') data.monthly = monthly();
    await costRows();
    if (e.amount !== null) data.amount = Number(e.amount);
  } else {
    data.served_mode = e.served_mode;
    if (e.served_mode === 'named') data.people = (await db('entry_people').where({ entry_id: entryId }).pluck('person_id')).sort();
    else data.headcount = e.people_served;
    data.activity_kind = e.activity_kind;
    if (e.activity_kind === 'funded') {
      data.amount = Number(e.amount);
      if (e.spending_type) data.spending_type = e.spending_type;
      // A People Served record with rows was saved before Business records existed.
      else await costRows();
    }
  }
  const story = await db('field_entries').where({ parent_entry_id: entryId, entry_type: 'story' }).orderBy('created_at').first('entry_id', 'story_title', 'note');
  if (story) data.story = { story_id: story.entry_id, title: story.story_title || '', text: story.note || '' };
  return data;
}

// The answer to a report the office already has. It carries the office's
// copy, so the phone can tell a plain repeat from a changed report and ask
// staff which version to keep. A phone on an older app ignores the extra key.
async function repeatAnswer(entryId, staffUserId) {
  const office = await officeCopy(entryId, staffUserId);
  return office ? { entry_id: entryId, duplicate: true, office } : { entry_id: entryId, duplicate: true };
}

// A correction from the phone: the items staff chose to keep from their own
// copy of a report the office already has. It is stored and waits for the
// office; it never changes the report by itself. `entryId` is already known
// to be a UUID. Returns { status, json } for the route to send.
const MAX_WAITING = 5;
async function saveCorrection(entryId, body, staffUserId) {
  const b = body && typeof body === 'object' ? body : {};
  const correctionId = typeof b.correction_id === 'string' && UUID.test(b.correction_id) ? b.correction_id.toLowerCase() : null;
  if (!correctionId) return { status: 400, json: { errors: ['This change has no valid ID. Open the report and choose again.'] } };
  const entry = await db('field_entries').where({ entry_id: entryId }).first();
  // The office does not have the report: the phone sends the whole report again.
  if (!entry) return { status: 404, json: { errors: ['Send the report first.'] } };
  // Sent before, and the answer was lost: nothing more to do.
  const have = await db('field_entry_corrections').where({ correction_id: correctionId }).first('correction_id', 'entry_id');
  if (have) return have.entry_id === entryId ? { status: 200, json: { correction_id: correctionId, duplicate: true } } : { status: 400, json: { errors: ['This change has an ID that is already used. Open the report and choose again.'] } };
  // Why 400 and not 403: the phone stops retrying on 400 and shows the message. Any other refusal it would send again later.
  if (entry.sent_by !== staffUserId && entry.recorded_by !== staffUserId) return { status: 400, json: { errors: ['This report belongs to another person. Tell the office what to change.'] } };
  const checked = checkCorrection(entry, b.fields);
  if (checked.errors.length) return { status: 400, json: { errors: checked.errors } };
  // A phone stuck in a loop must not fill the Review Queue.
  const waiting = Number((await db('field_entry_corrections').where({ entry_id: entryId, status: 'pending' }).count('* as n').first()).n);
  if (waiting >= MAX_WAITING) return { status: 400, json: { errors: ['The office already has changes waiting for this report. Tell the office what to change.'] } };

  const saved = await db.transaction(async (trx) => {
    const inserted = await trx('field_entry_corrections')
      .insert({ correction_id: correctionId, entry_id: entryId, sent_by: staffUserId, fields: JSON.stringify(checked.fields) })
      .onConflict('correction_id').ignore()
      .returning('correction_id');
    if (!inserted.length) return false;
    // Which items, never their text: notes can hold private details.
    await trx('staff_audit_events').insert({ staff_user_id: staffUserId, action: 'field_entry_correction_uploaded', target_type: 'field_entry', target_key: entryId, details: { correction_id: correctionId, fields: Object.keys(checked.fields) } });
    return true;
  });
  return { status: saved ? 201 : 200, json: { correction_id: correctionId, duplicate: !saved } };
}

// Corrections still waiting, for the Review Queue, oldest first.
function pendingCorrections(entryIds) {
  if (!entryIds.length) return Promise.resolve([]);
  return db('field_entry_corrections as c')
    .leftJoin('staff_users as s', 's.staff_user_id', 'c.sent_by')
    .whereIn('c.entry_id', entryIds).where('c.status', 'pending')
    .select('c.correction_id', 'c.entry_id', 'c.fields', 'c.created_at', 's.full_name as sent_by_name')
    .orderBy('c.created_at');
}

// Accept or dismiss a waiting correction. Accepting writes its items to the
// report; both write an Audit Log row, and accepting keeps the before and
// after there. Everything happens together or not at all.
// Returns 'done', 'gone' (already decided, or no such correction) or
// 'misfit' (the report has changed so the correction no longer fits it).
async function decideCorrection(correctionId, decision, staffUserId) {
  return db.transaction(async (trx) => {
    // Locked, so two people pressing Accept at once apply it once.
    const correction = await trx('field_entry_corrections').where({ correction_id: correctionId, status: 'pending' }).forUpdate().first();
    if (!correction) return 'gone';
    const details = { correction_id: correctionId };
    if (decision === 'accept') {
      const entry = await trx('field_entries').where({ entry_id: correction.entry_id }).forUpdate().first();
      const checked = checkCorrection(entry, correction.fields);
      if (checked.errors.length) return 'misfit';
      const before = {};
      // A date column comes back as midnight in the server's time zone; keep the day as written.
      const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      Object.keys(checked.columns).forEach((column) => { before[column] = entry[column] instanceof Date ? day(entry[column]) : entry[column]; });
      await trx('field_entries').where({ entry_id: correction.entry_id }).update(checked.columns);
      Object.assign(details, { before, after: checked.columns });
    }
    await trx('field_entry_corrections').where({ correction_id: correctionId }).update({ status: decision === 'accept' ? 'accepted' : 'dismissed', decided_by: staffUserId, decided_at: trx.fn.now() });
    await trx('staff_audit_events').insert({ staff_user_id: staffUserId, action: `field_entry_correction_${decision}`, target_type: 'field_entry', target_key: correction.entry_id, details });
    return 'done';
  });
}

// One record from the phone. `body.entry_id` is already known to be a UUID.
// Returns { status, json } for the route to send.
async function saveRecord(body, staffUserId) {
  const entryId = body.entry_id.toLowerCase();

  // Already on the server? The first answer can be lost on a weak signal, so
  // the phone sends again, perhaps after staff changed the report. A repeat
  // is never refused and never changes the report. It still saves the new
  // people and workers that are fit to save: the phone is about to mark them
  // as sent, and the next report that names them would be refused for ever
  // if they were not really here.
  const existing = await db('field_entries').where({ entry_id: entryId }).first('entry_id');
  if (existing) {
    const people = checkNewPeople(body.people_new, validDay(body.entry_date) ? body.entry_date : today());
    const workers = checkNewWorkers(body.workers_new);
    await db.transaction(async (trx) => {
      const added = await insertNames(trx, people.rows, workers.rows, staffUserId);
      // Counts only, never the names. A plain retry adds nothing and writes no row.
      if (added.people + added.workers > 0) {
        await trx('staff_audit_events').insert({ staff_user_id: staffUserId, action: 'field_names_added', target_type: 'field_entry', target_key: entryId, details: { people_added: added.people, workers_added: added.workers } });
      }
    });
    return { status: 200, json: await repeatAnswer(entryId, staffUserId) };
  }

  // Pillar and kind always come from the project, never from the phone.
  const projectId = Number(body.project_id);
  const project = Number.isInteger(projectId) && projectId > 0
    ? await db('projects as p').join('pillars as pl', 'pl.pillar_id', 'p.pillar_id').where('p.project_id', projectId).first('p.project_id', 'p.kind', 'pl.slug as pillar_slug')
    : null;
  const named = referencedIds(body);
  // A person taken off the list still counts as known here, so a report
  // saved before that can still be sent.
  const knownPeople = named.people.length ? await db('people').whereIn('person_id', named.people).pluck('person_id') : [];
  const knownWorkers = named.workers.length ? await db('workers').whereIn('worker_id', named.workers).pluck('worker_id') : [];

  const checked = checkRecord(body, { project: project || null, knownPeople: new Set(knownPeople), knownWorkers: new Set(knownWorkers) });
  if (checked.errors.length) return { status: 400, json: { errors: checked.errors } };

  // The phone stamps each report with who was signed in when it was saved.
  // sent_by is always the sign-in that sent it, so the two can differ when a
  // shared phone changes hands before it finds signal.
  // The stamp is only taken for a field account (employee or admin), so a
  // report cannot be put under an office account's name. A switched-off
  // account still counts: its report may have been saved before that.
  const stamp = Number(body.recorded_by);
  const stamped = Number.isInteger(stamp) && stamp > 0 && stamp !== staffUserId ? await db('staff_users').where({ staff_user_id: stamp }).first('role') : null;
  const recordedBy = stamped && canUseField(stamped.role) ? stamp : staffUserId;

  const audit = (row) => ({
    staff_user_id: staffUserId, action: 'field_entry_uploaded', target_type: 'field_entry', target_key: row.entry_id,
    details: { record_type: row.record_type || null, entry_type: row.entry_type, project_id: row.project_id, recorded_by: recordedBy },
  });

  // The record, everything that belongs to it and its audit rows are saved
  // together. If any part fails nothing is saved and the phone tries again.
  // A row ID that another report already uses. Nothing is saved, and the
  // phone gets 400 so it stops retrying and staff can fix it.
  const taken = () => Object.assign(new Error('row id taken'), { rowIdTaken: true });
  let saved;
  try {
    saved = await db.transaction(async (trx) => {
    // Every report starts as pending. Nothing counts in a public figure until
    // the office approves it in the Review Queue.
    const inserted = await trx('field_entries')
      .insert({ ...checked.row, recorded_by: recordedBy, sent_by: staffUserId, review_status: 'pending' })
      .onConflict('entry_id').ignore()
      .returning('entry_id');
    // Names first: the rows below point at them.
    await insertNames(trx, checked.peopleNew, checked.workersNew, staffUserId);
    // Two sends raced each other. The first copy wins; this one changes nothing more.
    if (!inserted.length) return false;

    if (checked.people.length) await trx('entry_people').insert(checked.people.map((personId) => ({ entry_id: entryId, person_id: personId })));
    // Why ignore and count, not a plain insert: a clash must be a clear
    // refusal, not a server error the phone would retry for ever.
    if (checked.materials.length && (await trx('entry_materials').insert(checked.materials).onConflict('material_id').ignore().returning('material_id')).length !== checked.materials.length) throw taken();
    if (checked.wages.length && (await trx('entry_wages').insert(checked.wages).onConflict('wage_id').ignore().returning('wage_id')).length !== checked.wages.length) throw taken();
    await trx('staff_audit_events').insert(audit(checked.row));

    if (checked.story) {
      const storyRow = { ...checked.story.row, recorded_by: recordedBy, sent_by: staffUserId, review_status: 'pending' };
      const story = await trx('field_entries').insert(storyRow).onConflict('entry_id').ignore().returning('entry_id');
      if (!story.length) throw taken();
      // The same consent row the old Story report writes.
      if (checked.story.consent) await trx('media_consent_events').insert({ target_type: 'story', target_key: storyRow.entry_id, event_type: 'consent', ...checked.story.consent, changed_by: staffUserId });
      await trx('staff_audit_events').insert(audit(storyRow));
    }
    return true;
    });
  } catch (error) {
    if (!error.rowIdTaken) throw error;
    return { status: 400, json: { errors: ['A row on this report has an ID that is already used. Remove the row and add it again.'] } };
  }
  return { status: saved ? 201 : 200, json: saved ? { entry_id: entryId, duplicate: false } : await repeatAnswer(entryId, staffUserId) };
}

// Adds what the Review Queue shows for each record: the people on it, the
// materials and wages rows, and their totals. Names of people served are
// private, so they are read from the database only when `names` is true
// (admins). Everyone else gets the P-0142 numbers and the count.
async function addReviewDetails(entries, { names }) {
  const ids = entries.filter((e) => e.record_type).map((e) => e.entry_id);
  const [people, materials, wages] = ids.length
    ? await Promise.all([
      db('entry_people as ep').join('people as p', 'p.person_id', 'ep.person_id').whereIn('ep.entry_id', ids)
        .select(names ? ['ep.entry_id', 'p.person_no', 'p.first_name', 'p.family_name', 'p.age_group'] : ['ep.entry_id', 'p.person_no'])
        .orderBy(names ? ['p.first_name', 'p.family_name'] : ['p.person_no']),
      db('entry_materials').whereIn('entry_id', ids).select('entry_id', 'item', 'quantity', 'unit_price').orderBy('item'),
      db('entry_wages as w').join('workers as k', 'k.worker_id', 'w.worker_id').whereIn('w.entry_id', ids)
        .select('w.entry_id', 'k.full_name', 'w.hours', 'w.amount').orderBy('k.full_name'),
    ])
    : [[], [], []];
  for (const entry of entries) {
    entry.people = people.filter((p) => p.entry_id === entry.entry_id).map((p) => ({ ...p, label: `P-${String(p.person_no).padStart(4, '0')}` }));
    entry.materials = materials.filter((m) => m.entry_id === entry.entry_id).map((m) => ({ ...m, line_total: Math.round(Number(m.quantity) * Number(m.unit_price) * 100) / 100 }));
    entry.wages = wages.filter((w) => w.entry_id === entry.entry_id);
    entry.materialsTotal = Math.round(entry.materials.reduce((sum, m) => sum + m.line_total, 0) * 100) / 100;
    entry.wagesTotal = Math.round(entry.wages.reduce((sum, w) => sum + Number(w.amount), 0) * 100) / 100;
  }
}

module.exports = { listPeople, listRemovedPeople, listWorkers, saveRecord, addReviewDetails, officeCopy, saveCorrection, pendingCorrections, decideCorrection };
