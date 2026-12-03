// Projects and Businesses in the staff admin (routes/admin/projects.js and
// routes/admin/businesses.js). Both pages edit the one `projects` table, the
// same rows Data Tables edits, so a change here reaches the field app list,
// the impact map and the pillar pages with no extra step.
//
// Money and people figures are never typed here. They come from approved
// field reports, read the same way services/results.js reads them.
const db = require('../db/knex');

// The two kinds of row in `projects`. The keys are what the database stores; the labels are what staff read.
const KINDS = { project: 'Project', business: 'Business' };
// The same three stages the public business pages know (migration 20261204_01).
const STAGES = { possible: 'Possible pilot', planned: 'Pilot planned', running: 'Running' };

// What staff see in the Status column. A business with a start date is
// running, which is how the public page decides it too.
function statusOf(p) {
  if (p.finished_on) return { key: 'closed', label: 'Finished' };
  if (p.kind !== 'business') return { key: 'partner_donor', label: 'Active' };
  if (p.start_date || p.stage === 'running') return { key: 'partner_donor', label: 'Running' };
  return { key: 'new', label: STAGES[p.stage] || STAGES.planned };
}

// Dates as YYYY-MM-DD text, so a time zone can never move one by a day.
const day = (column, as = column) => db.raw("to_char(??, 'YYYY-MM-DD') as ??", [column, as]);

// Field activity for each project. People served follows services/results.js:
// headcounts are added up, and a named person counts once per project.
function withActivity(query) {
  const entries = (where) => db('field_entries as e').whereRaw('e.project_id = p.project_id').where(where);
  return query.select(
    'p.project_id', 'p.pillar_id', 'p.slug', 'p.name', 'p.kind', 'p.description', 'p.province', 'p.stage', 'p.is_sample',
    db.raw('p.latitude::text as latitude'), db.raw('p.longitude::text as longitude'),
    day('p.start_date', 'start_date'), day('p.finished_on', 'finished_on'),
    'pl.name as pillar_name', 'pl.slug as pillar_slug',
    db('field_entries as e').whereRaw('e.project_id = p.project_id').select(db.raw("to_char(max(e.entry_date), 'YYYY-MM-DD')")).as('last_report'),
    entries({ 'e.review_status': 'approved' }).count('*').as('approved_reports'),
    entries({ 'e.review_status': 'pending' }).count('*').as('waiting_reports'),
    // Why IS DISTINCT FROM: reports from the old app have no served_mode (NULL), and a plain <> would leave them out.
    entries({ 'e.review_status': 'approved', 'e.entry_type': 'people_served' }).whereRaw("e.served_mode IS DISTINCT FROM 'named'").select(db.raw('coalesce(sum(e.people_served), 0)')).as('headcount'),
    db('entry_people as ep').join('field_entries as e', 'e.entry_id', 'ep.entry_id').whereRaw('e.project_id = p.project_id')
      .where({ 'e.review_status': 'approved', 'e.served_mode': 'named' }).countDistinct('ep.person_id').as('named'),
  );
}

// -9.500000 reads as -9.5 on the page and in the form.
const trim = (n) => (n === null ? null : String(Number(n)));
const shape = (p) => ({
  ...p,
  latitude: trim(p.latitude), longitude: trim(p.longitude),
  approved_reports: Number(p.approved_reports), waiting_reports: Number(p.waiting_reports),
  people_served: Number(p.headcount) + Number(p.named),
  status: statusOf(p),
});

// Current projects first, finished ones after them, each group in pillar
// order then by name.
async function list() {
  const rows = await withActivity(db('projects as p').join('pillars as pl', 'pl.pillar_id', 'p.pillar_id'))
    .orderByRaw('p.finished_on IS NOT NULL')
    .orderBy([{ column: 'pl.sort_order' }, { column: 'p.name' }]);
  return rows.map(shape);
}

// One project for its page. The ID comes from the address bar, so anything but a short whole number
// counts as not found. Nine digits always fits a PostgreSQL integer, so a made-up address cannot cause a database error.
async function one(id) {
  if (!/^\d{1,9}$/.test(String(id))) return null;
  const row = await withActivity(db('projects as p').join('pillars as pl', 'pl.pillar_id', 'p.pillar_id')).where('p.project_id', Number(id)).first();
  return row ? shape(row) : null;
}

// The newest field reports on one project, for its page. No names of people
// served are read, so an editor may see this list.
function recentReports(id, limit = 25) {
  return db('field_entries as e')
    .leftJoin('staff_users as s', 's.staff_user_id', 'e.recorded_by')
    .where('e.project_id', id)
    .select('e.entry_id', 'e.entry_type', 'e.record_type', 'e.review_status', 'e.people_served', 'e.served_mode', 'e.employees',
      'e.monthly_revenue', 'e.monthly_costs', 'e.students_enrolled', 'e.tuition_paid', 'e.amount', 'e.story_title', 'e.visit_status',
      day('e.entry_date', 'entry_date'), 's.full_name as recorded_by_name',
      db('entry_people as ep').whereRaw('ep.entry_id = e.entry_id').count('*').as('named_count'))
    .orderBy([{ column: 'e.entry_date', order: 'desc' }, { column: 'e.created_at', order: 'desc' }])
    .limit(limit);
}

// Rows in other tables that point at this project. A project with any of
// these cannot be deleted.
async function linked(id) {
  const [entries, problems] = await Promise.all([
    db('field_entries').where({ project_id: id }).count({ n: '*' }).first(),
    db('university_problems').where({ project_id: id }).count({ n: '*' }).first(),
  ]);
  return { reports: Number(entries.n), problems: Number(problems.n), any: Number(entries.n) + Number(problems.n) > 0 };
}

// "Auki Water Tank" -> "auki-water-tank". Accents are dropped so the address
// works everywhere. A number is added when another project has the name.
async function slugFor(name, trx = db) {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'project';
  // One query reads every slug that starts the same way, so the free number is found without a query per try.
  const taken = new Set(await trx('projects').where('slug', 'like', `${base}%`).pluck('slug'));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

// A real calendar date written as YYYY-MM-DD. Turning it back into text catches 31 February,
// which JavaScript would quietly move into March.
const isDate = (text) => {
  const d = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text);
};

// Checks a submitted form. `fields` names what this form may change, so the
// Businesses form cannot change a pillar or a map point. Returns the values
// to save and a plain message for each field that is wrong.
async function check(body, fields) {
  const text = (name) => String(body[name] === undefined || body[name] === null ? '' : body[name]).trim();
  const values = {};
  const errors = {};
  const has = (name) => fields.includes(name);

  if (has('name')) {
    const v = text('name');
    if (!v) errors.name = 'Enter a name.';
    else if (v.length > 120) errors.name = 'The name can be at most 120 characters.';
    else values.name = v;
  }
  if (has('pillar_id')) {
    const v = text('pillar_id');
    // Why look it up: the pillar must exist, so a changed form cannot save an ID that points nowhere.
    const found = /^\d{1,9}$/.test(v) ? await db('pillars').where({ pillar_id: Number(v) }).first('pillar_id') : null;
    if (!found) errors.pillar_id = 'Choose a pillar.';
    else values.pillar_id = found.pillar_id;
  }
  if (has('kind')) {
    const v = text('kind');
    if (!KINDS[v]) errors.kind = 'Choose project or business.';
    else values.kind = v;
  }
  if (has('description')) {
    const v = text('description');
    if (!v) errors.description = 'Enter a short description.';
    else if (v.length > 2000) errors.description = 'The description can be at most 2,000 characters.';
    else values.description = v;
  }
  if (has('province')) {
    const v = text('province');
    if (!v) errors.province = 'Enter the province or town.';
    else if (v.length > 60) errors.province = 'The place can be at most 60 characters.';
    else values.province = v;
  }
  if (has('latitude')) {
    const lat = text('latitude');
    const lon = text('longitude');
    // At most six decimal places, the precision the map point is kept at.
    const number = (v) => /^-?\d{1,3}(\.\d{1,6})?$/.test(v);
    // A map point needs both numbers. Both empty is allowed: the project then has no point on the map.
    if (!lat && !lon) Object.assign(values, { latitude: null, longitude: null });
    else if (!lat || !lon) errors[lat ? 'longitude' : 'latitude'] = 'Enter both latitude and longitude, or leave both empty.';
    else {
      if (!number(lat) || Math.abs(Number(lat)) > 90) errors.latitude = 'Latitude must be a number between -90 and 90, such as -9.43.';
      if (!number(lon) || Math.abs(Number(lon)) > 180) errors.longitude = 'Longitude must be a number between -180 and 180, such as 159.95.';
      if (!errors.latitude && !errors.longitude) Object.assign(values, { latitude: lat, longitude: lon });
    }
  }
  if (has('start_date')) {
    const v = text('start_date');
    if (v && !isDate(v)) errors.start_date = 'The start date must be a date such as 2026-12-31.';
    else values.start_date = v || null;
  }
  if (has('stage')) {
    // Only a business has a stage. `kind` is the submitted one, or business on the Businesses form.
    const kind = has('kind') ? values.kind : 'business';
    const v = text('stage');
    if (kind !== 'business') values.stage = null;
    else if (!STAGES[v]) errors.stage = 'Choose a stage for the business.';
    else values.stage = v;
  }
  if (has('is_sample')) values.is_sample = body.is_sample === 'true';
  return { values, errors };
}

// The fields that differ, as { field: { from, to } }, for the audit log.
function changes(before, values) {
  const out = {};
  for (const [key, to] of Object.entries(values)) {
    const from = before[key] === undefined ? null : before[key];
    // Why compare as text and as numbers: the database gives back -9.500000 where the form sends -9.5.
    // Without this, saving an unchanged form would write a change to the audit log.
    const same = from === to || (from !== null && to !== null && String(from) === String(to)) || (['latitude', 'longitude'].includes(key) && from !== null && to !== null && Number(from) === Number(to));
    if (!same) out[key] = { from, to };
  }
  return out;
}

// One audit log row for a change to a project. It uses the caller's transaction, so the change
// and its log row are saved together or not at all.
const audit = (trx, req, action, id, details) => trx('staff_audit_events').insert({
  staff_user_id: req.staffUser.staff_user_id, action, target_type: 'project', target_key: String(id), details,
});

module.exports = { KINDS, STAGES, statusOf, list, one, recentReports, linked, slugFor, check, changes, audit };
