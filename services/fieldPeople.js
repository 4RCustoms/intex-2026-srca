// Saves and reads the two-record field app's data: a Project Visit or People
// Served record with the people, workers, materials and wages that belong to
// it (docs/FIELD_APP_V2.md, sections C and E). The checks themselves are in
// services/fieldEntries.js; this file does the database work.

const db = require('../db/knex');
const { checkRecord, checkNewPeople, checkNewWorkers, referencedIds } = require('./fieldEntries');

// The saved list of people served, for the field app's picker. It carries no
// consent details, and leaves out anyone taken off the list.
function listPeople() {
  return db('people')
    .whereNull('removed_at')
    .select('person_id', 'person_no', 'first_name', 'family_name', 'age_group')
    .orderBy(['first_name', 'family_name']);
}

// Paid workers, for the wages rows.
function listWorkers() {
  return db('workers').select('worker_id', 'full_name').orderBy('full_name');
}

// People and workers the phone added. IDs already on the server are left as
// they are, so the same list can arrive on many reports.
async function insertNames(trx, peopleNew, workersNew, staffUserId) {
  if (peopleNew.length) await trx('people').insert(peopleNew.map((p) => ({ ...p, created_by: staffUserId }))).onConflict('person_id').ignore();
  if (workersNew.length) await trx('workers').insert(workersNew.map((w) => ({ ...w, created_by: staffUserId }))).onConflict('worker_id').ignore();
}

const today = () => new Date().toISOString().slice(0, 10);
const validDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());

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
    await db.transaction((trx) => insertNames(trx, people.rows, workers.rows, staffUserId));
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
  const stamp = Number(body.recorded_by);
  const recordedBy = Number.isInteger(stamp) && stamp > 0 && stamp !== staffUserId && (await db('staff_users').where({ staff_user_id: stamp }).first('staff_user_id'))
    ? stamp
    : staffUserId;

  const audit = (row) => ({
    staff_user_id: staffUserId, action: 'field_entry_uploaded', target_type: 'field_entry', target_key: row.entry_id,
    details: { record_type: row.record_type || null, entry_type: row.entry_type, project_id: row.project_id, recorded_by: recordedBy },
  });

  // The record, everything that belongs to it and its audit rows are saved
  // together. If any part fails nothing is saved and the phone tries again.
  const saved = await db.transaction(async (trx) => {
    const inserted = await trx('field_entries')
      .insert({ ...checked.row, recorded_by: recordedBy, sent_by: staffUserId, review_status: 'pending' })
      .onConflict('entry_id').ignore()
      .returning('entry_id');
    // Names first: the rows below point at them.
    await insertNames(trx, checked.peopleNew, checked.workersNew, staffUserId);
    // Two sends raced each other. The first copy wins; this one changes nothing more.
    if (!inserted.length) return false;

    if (checked.people.length) await trx('entry_people').insert(checked.people.map((personId) => ({ entry_id: entryId, person_id: personId })));
    // A row ID that somehow exists already is skipped, not a server error
    // the phone would retry for ever.
    if (checked.materials.length) await trx('entry_materials').insert(checked.materials).onConflict('material_id').ignore();
    if (checked.wages.length) await trx('entry_wages').insert(checked.wages).onConflict('wage_id').ignore();
    await trx('staff_audit_events').insert(audit(checked.row));

    if (checked.story) {
      const storyRow = { ...checked.story.row, recorded_by: recordedBy, sent_by: staffUserId, review_status: 'pending' };
      const story = await trx('field_entries').insert(storyRow).onConflict('entry_id').ignore().returning('entry_id');
      if (story.length) {
        // The same consent row the old Story report writes.
        if (checked.story.consent) await trx('media_consent_events').insert({ target_type: 'story', target_key: storyRow.entry_id, event_type: 'consent', ...checked.story.consent, changed_by: staffUserId });
        await trx('staff_audit_events').insert(audit(storyRow));
      }
    }
    return true;
  });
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

module.exports = { listPeople, listWorkers, saveRecord, addReviewDetails };
