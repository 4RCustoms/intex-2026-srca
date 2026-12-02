// Figures for the public Accountability dashboard, read from the database on
// every page view, so a donation staff enter or a field report they approve shows
// up on the next visit. Like services/results.js, only APPROVED field entries
// count, and donations come out only as totals: the donations table holds no
// names, so nothing here can show who gave.
const db = require('../db/knex');
const { SBD_PER_USD } = require('./results');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SOURCE_LABELS = {
  individual: 'Individuals',
  foundation: 'Foundations',
  business: 'Businesses',
  government: 'Government',
  other: 'Other',
};

// The years a visitor can pick: any year with a donation or an approved report.
async function years() {
  const rows = await db.raw(`
    SELECT DISTINCT extract(year FROM received_on)::int AS year FROM donations
    UNION
    SELECT DISTINCT extract(year FROM entry_date)::int FROM field_entries WHERE review_status = 'approved'
    ORDER BY year DESC
  `);
  return rows.rows.map((r) => r.year);
}

// Turns the query string into filters the queries can trust. Anything that
// is not one of the offered years or pillars is ignored, so a typed URL can
// never reach a query.
function readFilters(query, yearList, pillars) {
  const year = Number(query.year);
  const pillar = pillars.find((p) => p.slug === query.area);
  return {
    year: yearList.includes(year) ? year : null,
    pillarId: pillar ? pillar.pillar_id : null,
  };
}

function donationsQuery({ year, pillarId }) {
  const q = db('donations as d');
  if (year) q.whereRaw('extract(year FROM d.received_on) = ?', [year]);
  if (pillarId) q.where('d.pillar_id', pillarId);
  return q;
}

function entriesQuery({ year, pillarId }) {
  const q = db('field_entries as e')
    .join('projects as p', 'p.project_id', 'e.project_id')
    .where('e.review_status', 'approved');
  if (year) q.whereRaw('extract(year FROM e.entry_date) = ?', [year]);
  if (pillarId) q.where('p.pillar_id', pillarId);
  return q;
}

// Headcounts are reported again every month or term, so adding reports would
// count the same people many times. Take the latest report for each project
// in the chosen period instead (the same rule as services/results.js).
function latestPerProject(filters, entryType, column) {
  return db
    .from(
      entriesQuery(filters)
        .where('e.entry_type', entryType)
        .distinctOn('e.project_id')
        .select('e.project_id', `e.${column} as value`)
        .orderBy([{ column: 'e.project_id' }, { column: 'e.entry_date', order: 'desc' }])
        .as('latest')
    )
    .sum({ total: 'value' })
    .first();
}

async function dashboard(filters, pillars) {
  const [donations, donationsByPeriod, donationsByArea, donationsBySource, results, enrolled, employed, resultsByArea, latestDonation] = await Promise.all([
    donationsQuery(filters).sum({ total: 'd.amount_usd' }).count({ n: 'd.donation_id' })
      .select(db.raw('coalesce(bool_or(d.is_sample), false) as sample')).first(),
    // One bar per month for a chosen year, otherwise one bar per year.
    donationsQuery(filters)
      .select(db.raw(`extract(${filters.year ? 'month' : 'year'} FROM d.received_on)::int as period`))
      .sum({ total: 'd.amount_usd' })
      .groupBy('period').orderBy('period'),
    donationsQuery(filters).select('d.pillar_id').sum({ total: 'd.amount_usd' }).groupBy('d.pillar_id'),
    donationsQuery(filters).select('d.source_type').sum({ total: 'd.amount_usd' }).groupBy('d.source_type'),
    entriesQuery(filters)
      .count({ reports: 'e.entry_id' })
      .sum({ served: 'e.people_served', tuition: 'e.tuition_paid' })
      .max({ asOf: 'e.entry_date' })
      .select(db.raw('coalesce(bool_or(p.is_sample), false) as sample'))
      .first(),
    latestPerProject(filters, 'school_report', 'students_enrolled'),
    latestPerProject(filters, 'business_metrics', 'employees'),
    entriesQuery(filters).select('p.pillar_id').count({ reports: 'e.entry_id' }).sum({ served: 'e.people_served' }).groupBy('p.pillar_id'),
    donationsQuery(filters).max({ date: 'd.received_on' }).first(),
  ]);

  const money = (n) => Math.round(Number(n || 0));

  let periods;
  if (filters.year) {
    // Every month is listed, so a month with no donations reads as $0, not missing.
    const byMonth = Object.fromEntries(donationsByPeriod.map((r) => [r.period, money(r.total)]));
    periods = MONTHS.map((label, i) => ({ label, value: byMonth[i + 1] || 0 }));
  } else {
    periods = donationsByPeriod.map((r) => ({ label: String(r.period), value: money(r.total) }));
  }

  const areaTotals = Object.fromEntries(donationsByArea.map((r) => [r.pillar_id ?? 'general', money(r.total)]));
  const resultTotals = Object.fromEntries(resultsByArea.map((r) => [r.pillar_id, r]));
  const shownPillars = filters.pillarId ? pillars.filter((p) => p.pillar_id === filters.pillarId) : pillars;
  const areas = shownPillars.map((p) => ({
    name: p.name,
    slug: p.slug,
    donations: areaTotals[p.pillar_id] || 0,
    served: Number(resultTotals[p.pillar_id]?.served || 0),
    reports: Number(resultTotals[p.pillar_id]?.reports || 0),
  }));
  // Donations with no chosen area only belong in the view of every area.
  if (!filters.pillarId) areas.push({ name: 'General support', donations: areaTotals.general || 0, served: null, reports: null });

  // Each area's share of the donations shown, so visitors see where the money
  // goes as a percentage. Rounded, so the shares can add up to 99 or 101.
  const areaSum = areas.reduce((sum, a) => sum + a.donations, 0);
  areas.forEach((a) => { a.share = areaSum ? Math.round((a.donations / areaSum) * 100) : 0; });

  const asOf = [results.asOf, latestDonation.date].filter(Boolean).sort((a, b) => b - a)[0] || null;

  return {
    donationsTotal: money(donations.total),
    donationCount: Number(donations.n),
    periods,
    areas,
    sources: Object.entries(SOURCE_LABELS).map(([key, label]) => ({
      label,
      value: money(donationsBySource.find((r) => r.source_type === key)?.total),
    })).filter((s) => s.value > 0),
    peopleServed: Number(results.served || 0),
    studentsEnrolled: Number(enrolled.total || 0),
    peopleEmployed: Number(employed.total || 0),
    tuitionPaidUsd: Math.round(Number(results.tuition || 0) / SBD_PER_USD),
    reportsApproved: Number(results.reports),
    sample: donations.sample || results.sample,
    asOf,
  };
}

module.exports = { years, readFilters, dashboard };
