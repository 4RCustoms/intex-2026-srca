// Saves and reads the two-record field app's data: a Project Visit or People
// Served record with the people, workers, materials and wages that belong to
// it (docs/FIELD_APP_V2.md, sections C and E). The checks themselves are in
// services/fieldEntries.js; this file does the database work.

const db = require('../db/knex');
const { canUseField } = require('./staffAccounts');
const { checkRecord, checkNewPeople, checkNewWorkers, referencedIds } = require('./fieldEntries');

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
    return { status: 200, json: { entry_id: entryId, duplicate: true } };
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
  return { status: saved ? 201 : 200, json: { entry_id: entryId, duplicate: !saved } };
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

module.exports = { listPeople, listRemovedPeople, listWorkers, saveRecord, addReviewDetails };
