// Figures for the two staff Impact screens: Overview by pillar (/admin/impact)
// and Reports (/admin/reports). Every number comes from services/results.js,
// the same code the public site uses, narrowed to a period, a pillar or a
// project. Nothing is counted here.

const db = require('../db/knex');
const results = require('./results');

const sbd = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// A real YYYY-MM-DD date from the address, or ''.
function dateParam(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  // Why the round trip: JavaScript turns 31 February into 3 March. Turning the
  // date back into text and comparing catches a day that does not exist.
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? '' : value;
}

// The period chosen in the filter: a year, or a from/to range (the range wins
// when both are filled in). Unknown values are ignored, never an error.
function readPeriod(query) {
  let from = dateParam(query.from);
  let to = dateParam(query.to);
  // Dates typed in the wrong order are swapped, so the filter still answers.
  if (from && to && from > to) [from, to] = [to, from];
  const year = !from && !to && /^(19|20)\d{2}$/.test(String(query.year || '')) ? String(query.year) : '';
  if (year) return { opts: { from: `${year}-01-01`, to: `${year}-12-31` }, raw: { year, from: '', to: '' }, label: year };
  if (from || to) {
    const label = from && to ? `${day(from)} to ${day(to)}` : from ? `From ${day(from)}` : `Up to ${day(to)}`;
    return { opts: { from: from || undefined, to: to || undefined }, raw: { year: '', from, to }, label };
  }
  return { opts: {}, raw: { year: '', from: '', to: '' }, label: 'All time' };
}

// The four kinds of spending field staff record, in Solomon Islands dollars.
const SPENDING = [['schoolFees', 'School fees'], ['schoolSupplies', 'School supplies'], ['rawMaterials', 'Raw materials'], ['wages', 'Wages']];

// Everything shown for one pillar, or one project (opts.projectId), in a period.
async function summary(pillarId, opts) {
  const [head, money, businesses] = await Promise.all([results.headline(pillarId, opts), results.spending(pillarId, opts), results.businesses(opts)]);
  // Money in and out: the latest approved month for each business in scope.
  const reported = businesses.filter((b) => b.reported_on && (!pillarId || b.pillar_id === pillarId) && (!opts.projectId || b.project_id === opts.projectId));
  return {
    sample: head.sample,
    approvedReports: head.approvedReports,
    peopleServed: head.peopleServed,
    peopleNamed: head.peopleNamed,
    peopleHeadcount: head.peopleHeadcount,
    studentsEnrolled: head.studentsEnrolled,
    tuitionPaidUsd: head.tuitionPaidUsd,
    peopleEmployed: head.peopleEmployed,
    businesses: head.businesses,
    moneyIn: reported.reduce((sum, b) => sum + Number(b.monthly_revenue || 0), 0),
    moneyOut: reported.reduce((sum, b) => sum + Number(b.monthly_costs || 0), 0),
    spending: SPENDING.map(([key, label]) => ({ label, amount: money[key] })),
    spendingTotal: money.total,
    asOf: head.asOf,
  };
}

// Pillars in their saved order (sort_order), for the pillar filters on the staff
// pages. The id is a second sort, so two with the same number keep one order.
const pillars = () => db('pillars').select('pillar_id', 'name', 'slug').orderBy(['sort_order', 'pillar_id']);

module.exports = { readPeriod, summary, pillars, sbd, SPENDING };
