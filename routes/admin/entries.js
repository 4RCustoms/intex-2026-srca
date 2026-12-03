// Field Work: All entries (/admin/entries). Every field entry, whatever its
// status, with filters. A list to look things up in: each row opens the entry
// in the Review Queue, which is where approving and rejecting happen.
// Names of people served are not read here.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.
const { ENTRY_TYPES, RECORD_LABELS, SPENDING_TYPES } = require('../../services/fieldEntries');
const impact = require('../../services/impactReport');

const router = express.Router();
// Why: A fixed page size keeps the page quick to load however many entries there are.
const PAGE_SIZE = 100;
const STATUSES = { pending: 'Waiting for review', approved: 'Approved', rejected: 'Rejected' };
const count = (n) => Number(n || 0).toLocaleString('en-US');

// The kind of entry in the words the Review Queue uses.
function typeLabel(e) {
  if (e.record_type) return RECORD_LABELS[e.record_type === 'visit' && e.entry_type === 'business_metrics' ? 'visit_monthly' : e.record_type];
  return (ENTRY_TYPES[e.entry_type] || {}).label || e.entry_type;
}

// The one figure that says most about the entry, for scanning the list.
function figure(e) {
  if (e.entry_type === 'story') return e.story_title || '';
  if (e.named_people) return `${count(e.named_people)} named ${Number(e.named_people) === 1 ? 'person' : 'people'}`;
  if (e.people_served !== null) return `${count(e.people_served)} people served`;
  if (e.spending_type && e.amount !== null) return `${SPENDING_TYPES[e.spending_type]} SBD ${impact.sbd(e.amount)}`;
  if (e.amount !== null) return `SBD ${impact.sbd(e.amount)} spent`;
  if (e.employees !== null) return `${count(e.employees)} workers`;
  if (e.students_enrolled !== null) return `${count(e.students_enrolled)} students enrolled`;
  return '';
}

// Why: Accept only known values, so the query never uses raw input.
async function readFilters(query) {
  const [projects, pillars, staff] = await Promise.all([
    db('projects').select('project_id', 'name').orderBy('name'),
    impact.pillars(),
    // Only people who have recorded an entry, so the list stays short.
    db('staff_users as s').whereIn('s.staff_user_id', db('field_entries').whereNotNull('recorded_by').distinct('recorded_by')).select('s.staff_user_id', 's.full_name').orderBy('s.full_name'),
  ]);
  const pick = (list, key, value) => (list.some((row) => String(row[key]) === String(value)) ? String(value) : '');
  const period = impact.readPeriod({ from: query.from, to: query.to });
  return {
    projects, pillars, staff,
    raw: {
      project: pick(projects, 'project_id', query.project),
      pillar: pick(pillars, 'pillar_id', query.pillar),
      status: STATUSES[query.status] ? query.status : '',
      by: pick(staff, 'staff_user_id', query.by),
      from: period.raw.from,
      to: period.raw.to,
      sort: query.sort === 'oldest' ? 'oldest' : '',
    },
  };
}

// Every role may read the list, and nothing here changes an entry. Opening it is recorded (services/viewAudit.js).
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('All entries'), async (req, res, next) => {
  try {
    const filters = await readFilters(req.query);
    const f = filters.raw;
    // Built fresh on each call, so the rows and the count use exactly the same filters.
    const base = () => {
      const q = db('field_entries as e').join('projects as p', 'p.project_id', 'e.project_id').join('pillars as pl', 'pl.pillar_id', 'p.pillar_id');
      if (f.project) q.where('e.project_id', Number(f.project));
      if (f.pillar) q.where('p.pillar_id', Number(f.pillar));
      if (f.status) q.where('e.review_status', f.status);
      if (f.by) q.where('e.recorded_by', Number(f.by));
      if (f.from) q.where('e.entry_date', '>=', f.from);
      if (f.to) q.where('e.entry_date', '<=', f.to);
      return q;
    };
    // Why: The page number comes from the address, so it is held between 1 and 1000 and cannot ask for a huge offset.
    const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
    const direction = f.sort === 'oldest' ? 'asc' : 'desc';
    const [rows, total] = await Promise.all([
      base().leftJoin('staff_users as s', 's.staff_user_id', 'e.recorded_by')
        .select('e.entry_id', 'e.entry_date', 'e.entry_type', 'e.record_type', 'e.review_status', 'e.story_title', 'e.people_served', 'e.served_mode', 'e.spending_type', 'e.amount', 'e.employees', 'e.students_enrolled',
          'p.name as project_name', 'pl.name as pillar_name', 's.full_name as recorded_by_name',
          // How many people a record names. A count only; the names stay in the Review Queue.
          db.raw("(SELECT count(*) FROM entry_people ep WHERE ep.entry_id = e.entry_id AND e.served_mode = 'named')::int AS named_people"))
        // Why: entry_id is the last tie-break, so entries with the same date keep one order from page to page.
        .orderBy([{ column: 'e.entry_date', order: direction }, { column: 'e.created_at', order: direction }, { column: 'e.entry_id' }])
        .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
      base().count({ n: 'e.entry_id' }).first(),
    ]);
    const params = (extra = {}) => new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v)).toString();
    const found = Number(total.n);
    // Why: The list shows staff names and field work, so no browser or proxy may keep a copy.
    res.set('Cache-Control', 'no-store');
    res.render('admin/entries', {
      title: 'All entries | SR&C staff', description: 'Every field entry, with filters.', noindex: true,
      entries: rows.map((e) => ({ ...e, type: typeLabel(e), figure: figure(e), status: STATUSES[e.review_status] })),
      filters, statuses: STATUSES, count: found, page, pages: Math.max(1, Math.ceil(found / PAGE_SIZE)),
      query: params(), filtered: Boolean(params({ sort: '' })),
      // The Date heading turns the order round and keeps the filters.
      sortLink: `/admin/entries?${params({ sort: f.sort === 'oldest' ? '' : 'oldest' })}`.replace(/\?$/, ''),
      oldestFirst: f.sort === 'oldest',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
