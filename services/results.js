// The figures the site reports about SR&C's work: people served, jobs,
// students, tuition, spending, the impact map and stories. The public pages,
// the chatbot and the staff Impact, Reports and Review Queue pages all ask
// here, so the same question always gets the same answer.
const db = require('../db/knex');

// Field staff record tuition in Solomon Islands dollars, the currency it is
// paid in. Most donors are in the US, so the Education page shows US dollars.
// A fixed rate keeps the figure steady and needs no outside service; update
// it here when the rate moves, and the page states the rate it used.
const SBD_PER_USD = 8.4;

// Public numbers are always calculated here from APPROVED field entries.
// Nobody types a result into a page, so a figure can be traced to its entries.

// Staff reports (Impact and Reports in the admin) ask the same questions for
// one project or a span of visit dates. They pass `opts` to the functions
// below: { projectId, from, to } with dates as YYYY-MM-DD. Public pages pass
// nothing, so their figures are the all-time ones. One rule, two readers.
function within(query, opts = {}) {
  if (opts.projectId) query.where('e.project_id', opts.projectId);
  if (opts.from) query.where('e.entry_date', '>=', opts.from);
  if (opts.to) query.where('e.entry_date', '<=', opts.to);
  return query;
}

// A business reports its headcount every month. Adding the months together
// would count the same people many times, so we take only the most recent
// approved report for each business.
function latestBusinessMetrics(opts) {
  return within(db('field_entries as e'), opts)
    .distinctOn('e.project_id')
    .select('e.project_id', 'e.employees', 'e.hours_worked', 'e.monthly_revenue', 'e.monthly_costs', 'e.entry_date')
    .where({ 'e.review_status': 'approved', 'e.entry_type': 'business_metrics' })
    // Newest month the numbers are for, not newest visit: staff can enter an
    // older month late. Reports from the old app have no month, so their
    // visit date stands in. The last two columns settle ties the same way
    // every time.
    .orderByRaw("e.project_id, COALESCE(e.business_month, date_trunc('month', e.entry_date)::date) DESC, e.entry_date DESC, e.created_at DESC");
}

// A school reports how many students are enrolled each term. As with
// headcount above, only the most recent approved report for each project
// counts, so a student is not counted once per term.
function latestSchoolReports(opts) {
  return within(db('field_entries as e'), opts)
    .distinctOn('e.project_id')
    .select('e.project_id', 'e.students_enrolled')
    .where({ 'e.review_status': 'approved', 'e.entry_type': 'school_report' })
    .orderBy([{ column: 'e.project_id' }, { column: 'e.entry_date', order: 'desc' }]);
}

// People served, for the whole organisation or one pillar: by headcount, and
// by name. headline() and the yearly trend on the staff Impact page both read
// this, so the two can never disagree. Paid workers and Business records are
// never counted here.
async function people(pillarId, opts) {
  const scope = (query) => within(pillarId ? query.where('p.pillar_id', pillarId) : query, opts);

  // People counted by headcount. Reports from the old app have no
  // served_mode, so IS DISTINCT FROM keeps them here (a plain <> would drop
  // every one of them, because null is not equal to anything).
  const headcount = await scope(
    db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where({ 'e.review_status': 'approved', 'e.entry_type': 'people_served' })
      .whereRaw("e.served_mode IS DISTINCT FROM 'named'")
      // A Business record is never people served, even if a row is edited by hand.
      .whereRaw("e.record_type IS DISTINCT FROM 'business'")
      .sum({ total: 'e.people_served' })
      .first()
  );

  // People recorded by name. One person on five records counts once.
  const named = await scope(
    db('entry_people as ep')
      .join('field_entries as e', 'e.entry_id', 'ep.entry_id')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where({ 'e.review_status': 'approved', 'e.served_mode': 'named' })
      .whereRaw("e.record_type IS DISTINCT FROM 'business'")
      .countDistinct({ total: 'ep.person_id' })
      .first()
  );
  return { named: Number(named.total || 0), headcount: Number(headcount.total || 0) };
}

// Headline results, for the whole organisation or for one pillar.
async function headline(pillarId, opts) {
  const onPillar = (query) => (pillarId ? query.where('p.pillar_id', pillarId) : query);
  const scope = (query) => within(onPillar(query), opts);
  const served = await people(pillarId, opts);

  // Only the pillar filter here: latestBusinessMetrics has already applied the
  // project and date filters. The same goes for enrolled below.
  const employed = await onPillar(
    db.from(latestBusinessMetrics(opts).as('m'))
      .join('projects as p', 'p.project_id', 'm.project_id')
      .sum({ total: 'm.employees' })
      .count({ businesses: 'm.project_id' })
      .first()
  );

  const enrolled = await onPillar(
    db.from(latestSchoolReports(opts).as('s'))
      .join('projects as p', 'p.project_id', 's.project_id')
      .sum({ total: 's.students_enrolled' })
      .first()
  );

  // Tuition is money paid each term, so every approved report adds to it:
  // old School reports, and School fees on a People Served record. Other row
  // types are left out on purpose. Data Tables lets an admin type
  // tuition_paid on any row, and such a row has never counted.
  const tuition = await scope(
    db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where('e.review_status', 'approved')
      .where((q) => q.where('e.entry_type', 'school_report').orWhere('e.spending_type', 'school_fees'))
      .sum({ total: 'e.tuition_paid' })
      .first()
  );

  // The date of the newest approved report, so a page can say how fresh the figures are.
  const asOf = await scope(
    db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where('e.review_status', 'approved')
      .max({ date: 'e.entry_date' })
      .first()
  );

  // Until SRCA staff approve a report on a real project, every figure comes
  // from the labeled sample projects, and the page has to say so.
  const real = await scope(
    db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where({ 'e.review_status': 'approved', 'p.is_sample': false })
      .count({ n: 'e.entry_id' })
      .first()
  );

  // How many approved reports the figures above come from (staff pages only).
  const reports = await scope(
    db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where('e.review_status', 'approved')
      .count({ n: 'e.entry_id' })
      .first()
  );

  return {
    sample: Number(real.n) === 0,
    approvedReports: Number(reports.n),
    peopleServed: served.named + served.headcount,
    peopleNamed: served.named,
    peopleHeadcount: served.headcount,
    peopleEmployed: Number(employed.total || 0),
    businesses: Number(employed.businesses || 0),
    studentsEnrolled: Number(enrolled.total || 0),
    tuitionPaidUsd: Math.round(Number(tuition.total || 0) / SBD_PER_USD),
    asOf: asOf.date,
  };
}

// Money spent, by category, from approved People Served records. In Solomon
// Islands dollars. Shown on the Review Queue; no public page reads it yet.
async function spending(pillarId, opts) {
  const approved = (query) => {
    within(query.join('projects as p', 'p.project_id', 'e.project_id').where('e.review_status', 'approved'), opts);
    return pillarId ? query.where('p.pillar_id', pillarId) : query;
  };
  const byType = await approved(db('field_entries as e'))
    .whereNotNull('e.spending_type')
    .groupBy('e.spending_type')
    .select('e.spending_type')
    .sum({ total: 'e.amount' });
  const materials = await approved(db('entry_materials as m').join('field_entries as e', 'e.entry_id', 'm.entry_id'))
    // Each line rounded to cents first, as the Review Queue shows it.
    .sum({ total: db.raw('ROUND(m.quantity * m.unit_price, 2)') })
    .first();
  const wages = await approved(db('entry_wages as w').join('field_entries as e', 'e.entry_id', 'w.entry_id'))
    .sum({ total: 'w.amount' })
    .first();
  const of = (type) => Number((byType.find((r) => r.spending_type === type) || {}).total || 0);
  const cents = (n) => Math.round(Number(n || 0) * 100) / 100;
  const out = { schoolFees: cents(of('school_fees')), schoolSupplies: cents(of('school_supplies')), rawMaterials: cents(materials.total), wages: cents(wages.total) };
  return { ...out, total: cents(out.schoolFees + out.schoolSupplies + out.rawMaterials + out.wages) };
}

// Share of last month's costs that the business paid from its own revenue,
// capped at 100. A business is self-sustaining when this reaches 100.
// Null when the report has no costs, so the page shows nothing rather than 0.
function costsCovered(revenue, costs) {
  if (revenue === null || !Number(costs)) return null;
  return Math.min(100, Math.round((Number(revenue) / Number(costs)) * 100));
}

// Every SRCA business with its latest approved figures (null until a report
// has been approved).
async function businesses(opts) {
  const rows = await db('projects as p')
    .leftJoin(latestBusinessMetrics(opts).as('m'), 'm.project_id', 'p.project_id')
    .where('p.kind', 'business')
    .select('p.*', 'm.employees', 'm.hours_worked', 'm.monthly_revenue', 'm.monthly_costs', 'm.entry_date as reported_on')
    .orderBy(['p.start_date', 'p.project_id']); // pilots with no date: oldest entry first
  return rows.map((b) => ({ ...b, costsCovered: costsCovered(b.monthly_revenue, b.monthly_costs) }));
}

// Projects with at least one approved report, and how many, for staff
// reports: "which projects do these totals cover?"
function projectsCovered(pillarId, opts) {
  const query = within(db('field_entries as e'), opts)
    .join('projects as p', 'p.project_id', 'e.project_id')
    .join('pillars as pl', 'pl.pillar_id', 'p.pillar_id')
    .where('e.review_status', 'approved')
    .groupBy('p.project_id', 'p.name', 'p.kind', 'p.is_sample', 'pl.name', 'pl.pillar_id', 'pl.sort_order')
    .select('p.project_id', 'p.name', 'p.kind', 'p.is_sample', 'pl.name as pillar_name', 'pl.pillar_id')
    .count({ reports: 'e.entry_id' })
    .orderBy(['pl.sort_order', 'p.name']);
  return pillarId ? query.where('p.pillar_id', pillarId) : query;
}

// The years that have approved reports, newest first, for the year filter.
async function years() {
  const rows = await db('field_entries').where('review_status', 'approved').distinct(db.raw('EXTRACT(YEAR FROM entry_date)::int AS year')).orderBy('year', 'desc');
  return rows.map((r) => r.year);
}

// Projects and businesses for the impact map. A place appears only once at
// least one of its field entries has been approved, so the map never shows
// work that staff have not checked.
function mapPlaces() {
  const approved = db('field_entries')
    .where('review_status', 'approved')
    .groupBy('project_id')
    .select('project_id')
    .sum({ people_served: 'people_served' })
    .max({ last_report: 'entry_date' })
    .as('a');
  // The newest approved note for each place, shown as a short update.
  const latestNote = db('field_entries')
    .distinctOn('project_id')
    .select('project_id', 'note')
    .where('review_status', 'approved')
    .whereNotNull('note')
    .orderBy([{ column: 'project_id' }, { column: 'entry_date', order: 'desc' }])
    .as('n');
  return db('projects as p')
    .join(approved, 'a.project_id', 'p.project_id')
    .join('pillars as pl', 'pl.pillar_id', 'p.pillar_id')
    .leftJoin(latestNote, 'n.project_id', 'p.project_id')
    .leftJoin(latestBusinessMetrics().as('m'), 'm.project_id', 'p.project_id')
    // A place with no map point cannot be drawn.
    .whereNotNull('p.latitude')
    .select('p.*', 'pl.name as pillar_name', 'pl.slug as pillar_slug', 'a.people_served', 'a.last_report', 'n.note', 'm.employees')
    .orderBy('p.name');
}

// Approved success stories, newest first, with the pillar each belongs to.
// Like every public figure, a story appears only after staff approve it.
function stories() {
  return db('field_entries as e')
    .join('projects as p', 'p.project_id', 'e.project_id')
    .join('pillars as pl', 'pl.pillar_id', 'p.pillar_id')
    .where({ 'e.review_status': 'approved', 'e.entry_type': 'story' })
    .whereNotNull('e.story_title')
    .select('e.entry_id', 'e.story_title', 'e.note', 'e.entry_date', 'p.name as project_name', 'p.province', 'p.is_sample', 'pl.slug as pillar_slug')
    .orderBy('e.entry_date', 'desc');
}

// What a gift pays for, in US dollars, for the Give page (routes/public/give.js).
// Why only real projects: an estimate worked out from the labeled sample
// projects would be an invented fact about SR&C. Until staff approve reports
// on real projects each figure is null and the page shows no estimate.
async function givingFacts() {
  // The average cost of one student's term: tuition paid divided by students
  // enrolled, across the same approved school reports.
  const school = await db('field_entries as e')
    .join('projects as p', 'p.project_id', 'e.project_id')
    .where({ 'e.review_status': 'approved', 'e.entry_type': 'school_report', 'p.is_sample': false })
    .whereNotNull('e.tuition_paid')
    .where('e.students_enrolled', '>', 0)
    .sum({ tuition: 'e.tuition_paid', students: 'e.students_enrolled' })
    .first();
  const termUsd = Number(school.students) ? Number(school.tuition) / Number(school.students) / SBD_PER_USD : null;

  // Businesses not yet covering their costs: how much a month each is short,
  // from its latest approved report. Smallest gap first.
  const gaps = (await businesses())
    .filter((b) => !b.is_sample && b.monthly_costs !== null && b.monthly_revenue !== null)
    .map((b) => ({ name: b.name, gapUsd: (Number(b.monthly_costs) - Number(b.monthly_revenue)) / SBD_PER_USD }))
    // Under one dollar rounds to nothing, and the page divides by this figure.
    .filter((b) => b.gapUsd >= 1)
    .sort((a, b) => a.gapUsd - b.gapUsd);

  return {
    termUsd: termUsd ? Math.round(termUsd * 100) / 100 : null,
    smallestGap: gaps[0] ? { name: gaps[0].name, gapUsd: Math.round(gaps[0].gapUsd) } : null,
    businessesShort: gaps.length,
    rate: SBD_PER_USD,
  };
}

module.exports = { headline, people, spending, businesses, projectsCovered, years, mapPlaces, stories, givingFacts, SBD_PER_USD };
