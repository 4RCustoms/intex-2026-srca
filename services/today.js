// What the Today page shows below its tiles: one line for each thing that is
// waiting for a person, with the address that opens it. The tiles already
// carry the totals, so no line here repeats a total as a sentence.
const db = require('../db/knex');
const form = require('./inquiryForm');
const results = require('./results');
const library = require('./cms/library');
const { isOverdue } = require('./responseDeadline');

const DAY_MS = 24 * 60 * 60 * 1000;
const MOST = 8; // Why: The list is for the next few jobs; the full queues are one click away.

// Unanswered inquiries, longest wait first. Late ones lead (a reply within
// five working days is promised to the person who wrote).
async function inquiryLines(now) {
  const rows = await db('inquiries as i').join('contacts as c', 'c.contact_id', 'i.contact_id')
    // Why: Only status "new" is unanswered, and an archived inquiry is finished
    // with, so neither a handled nor an archived one shows as waiting.
    .where({ 'i.status': 'new' }).whereNull('i.archived_at')
    .select('i.inquiry_id', 'i.inquiry_type', 'i.status', 'i.created_at', 'c.full_name')
    .orderBy('i.created_at', 'asc');
  const lines = rows.map((row) => {
    const late = isOverdue(row, now);
    const days = Math.floor((now.getTime() - new Date(row.created_at).getTime()) / DAY_MS);
    const type = form.INQUIRY_TYPES[row.inquiry_type] || 'Other';
    return { late, href: `/admin/inquiries/${row.inquiry_id}`, text: late ? `Inquiry from ${row.full_name} has waited ${days} days with no reply` : `New inquiry from ${row.full_name} (${type})` };
  });
  const shown = lines.slice(0, MOST);
  // Why: The extra line is marked late when any inquiry it stands for is late,
  // so a late one past the first eight is still flagged.
  if (lines.length > MOST) shown.push({ late: lines.slice(MOST).some((l) => l.late), href: '/admin/inquiries?status=new', text: 'More new inquiries' });
  return shown;
}

// One line per project that has field entries waiting, oldest first.
async function reviewLines() {
  // Why: Every line opens the same Review Queue page, so one line per project
  // is enough. A line per entry would repeat the same link.
  const rows = await db('field_entries as e').join('projects as p', 'p.project_id', 'e.project_id')
    .where({ 'e.review_status': 'pending' }).groupBy('p.project_id', 'p.name')
    .select('p.name').min({ oldest: 'e.created_at' }).orderBy('oldest', 'asc');
  const shown = rows.slice(0, MOST).map((row) => ({ href: '/admin/review', text: `Field entries from ${row.name} are waiting for review` }));
  if (rows.length > MOST) shown.push({ href: '/admin/review', text: 'More field entries are waiting for review' });
  return shown;
}

// Uploads that show people and have no consent on file stay off the website
// until an admin records consent. One line, because they are fixed in one place.
async function consentLines() {
  // Why: The media library already works out each item's consent status, so
  // this reuses it and the two pages cannot disagree.
  const { all } = await library.list(library.readQuery({}));
  const missing = all.filter((item) => item.source === 'upload' && item.shows_people && item.consentStatus === 'missing');
  if (!missing.length) return [];
  return [{ late: true, href: '/admin/consent?tab=photos', text: missing.length === 1 ? `"${missing[0].name}" shows people and has no consent on file` : 'Photos that show people have no consent on file' }];
}

// Everything the Today page needs beyond the sidebar counts.
async function load(now = new Date()) {
  // Why: The four lookups do not depend on each other, so they run together.
  const [headline, inquiries, review, consent] = await Promise.all([results.headline(), inquiryLines(now), reviewLines(), consentLines()]);
  // Why: Late lines first, then the rest in the order above.
  const waiting = [...inquiries, ...review, ...consent];
  return { peopleServed: headline.peopleServed, sample: headline.sample, waiting: [...waiting.filter((l) => l.late), ...waiting.filter((l) => !l.late)] };
}

module.exports = { load };
