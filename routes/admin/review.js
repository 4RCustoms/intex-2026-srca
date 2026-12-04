// Review Queue: field reports wait here until an admin approves
// them. Approving is the only step that changes public numbers, because
// services/results.js reads approved entries only.

const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.
const { ENTRY_TYPES, UUID, RECORD_LABELS, VISIT_STATUSES, SPENDING_TYPES, CORRECTION_FIELDS } = require('../../services/fieldEntries');
const fieldPeople = require('../../services/fieldPeople');
const results = require('../../services/results');

const router = express.Router();
const STATUSES = { pending: 'Waiting for review', approved: 'Approved', rejected: 'Rejected' };
const FIGURES = {
  people_served: 'People served', employees: 'Workers', hours_worked: 'Hours worked',
  monthly_revenue: 'Money in (SBD)', monthly_costs: 'Money out (SBD)',
  students_enrolled: 'Students enrolled', tuition_paid: 'Tuition paid (SBD)',
};
const NOTICES = {
  approved: 'Report approved. Public numbers now include it.',
  rejected: 'Report rejected.',
  correction_accepted: 'Correction accepted. The report now shows the change.',
  correction_dismissed: 'Correction dismissed. The report was not changed.',
  correction_gone: 'That correction was already decided.',
  correction_misfit: 'That correction no longer fits the report, so nothing was changed. Dismiss it.',
};
const count = (n) => Number(n || 0).toLocaleString('en-US');
const sbd = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthName = (d) => new Date(d).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// The figures shown for a Project Visit, People Served or Business record.
// Reports from the old app have no record_type and keep the plain FIGURES list.
function recordFigures(e) {
  const out = [];
  const monthly = () => {
    if (e.entry_type !== 'business_metrics') return;
    if (e.business_month) out.push({ label: 'Numbers for', value: monthName(e.business_month) });
    for (const key of ['employees', 'hours_worked']) if (e[key] !== null) out.push({ label: FIGURES[key], value: count(e[key]) });
    for (const key of ['monthly_revenue', 'monthly_costs']) if (e[key] !== null) out.push({ label: FIGURES[key], value: sbd(e[key]) });
  };
  if (e.record_type === 'visit') {
    if (e.visit_status) out.push({ label: 'Status', value: VISIT_STATUSES[e.visit_status] });
    monthly();
    return out;
  }
  if (e.record_type === 'business') {
    monthly();
    if (e.amount !== null) out.push({ label: 'Total spent (SBD)', value: sbd(e.amount) });
    return out;
  }
  if (e.served_mode === 'headcount') out.push({ label: 'People served', value: `About ${count(e.people_served)} ${Number(e.people_served) === 1 ? 'person' : 'people'} (headcount)` });
  if (e.served_mode === 'named') out.push({ label: 'People served', value: `${count(e.people.length)} named` });
  if (e.spending_type) out.push({ label: `${SPENDING_TYPES[e.spending_type]} (SBD)`, value: sbd(e.amount) });
  else if (e.activity_kind === 'funded') out.push({ label: 'Total spent (SBD)', value: sbd(e.amount) });
  return out;
}

// A correction from the phone, as rows of "item, report now, change to".
// `fields` is what the phone sent (services/fieldEntries.js, checkCorrection).
const dayWords = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
// A date column comes back as midnight in the server's time zone; keep the day as written.
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const words = (v) => (v ? String(v) : 'Nothing written');
const monthlyWords = (m) => `${monthName(`${m.month}-01`)}: ${count(m.workers)} workers, ${count(m.hours)} hours, SBD ${sbd(m.money_in)} in, SBD ${sbd(m.money_out)} out`;
const placeWords = (p) => (p ? `${Number(p.latitude).toFixed(5)}, ${Number(p.longitude).toFixed(5)}` : 'No location');
function correctionRows(e, fields) {
  const now = {
    entry_date: () => dayWords(localDay(e.entry_date)),
    visit_status: () => VISIT_STATUSES[e.visit_status] || 'Not set',
    note: () => words(e.note),
    extra_note: () => words(e.extra_note),
    place_text: () => words(e.place_text),
    headcount: () => count(e.people_served),
    amount: () => sbd(e.amount),
    monthly: () => (e.business_month ? monthlyWords({ month: localDay(e.business_month).slice(0, 7), workers: e.employees, hours: e.hours_worked, money_in: e.monthly_revenue, money_out: e.monthly_costs }) : 'None'),
    location: () => placeWords(e.latitude !== null && e.longitude !== null ? e : null),
  };
  const next = {
    entry_date: dayWords, visit_status: (v) => VISIT_STATUSES[v] || String(v), note: words, extra_note: words, place_text: words,
    headcount: count, amount: sbd, monthly: monthlyWords, location: placeWords,
  };
  // Why: Only items this page has words for are listed, so an unexpected key from the phone is left out instead of breaking the page.
  return Object.keys(fields || {}).filter((key) => now[key]).map((key) => ({ label: CORRECTION_FIELDS[key], before: now[key](), after: next[key](fields[key]) }));
}

// The Review Queue list for one status tab (pending by default), with each report's
// figures and photos. Every role may read it; only admins decide.
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Review Queue'), async (req, res, next) => {
  try {
    // All entries (/admin/entries) opens one report here: ?entry=<id> shows that report alone, on the tab for its status.
    const one = UUID.test(String(req.query.entry || '')) ? await db('field_entries').where({ entry_id: String(req.query.entry).toLowerCase() }).first('entry_id', 'review_status') : null;
    const status = one ? one.review_status : STATUSES[req.query.status] ? req.query.status : 'pending';
    const load = () => db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .leftJoin('staff_users as s', 's.staff_user_id', 'e.recorded_by')
      .leftJoin('staff_users as sender', 'sender.staff_user_id', 'e.sent_by')
      .where('e.review_status', status)
      .select('e.*', 'p.name as project_name', 's.full_name as recorded_by_name', 'sender.full_name as sent_by_name');
    // Why: Waiting reports are listed oldest first, so none is left unread;
    // decided tabs show the newest first. 100 rows keeps the page quick.
    let entries = await load()
      .modify((q) => { if (one) q.where('e.entry_id', one.entry_id); })
      .orderBy([{ column: 'e.entry_date', order: status === 'pending' ? 'asc' : 'desc' }, { column: 'e.created_at', order: 'asc' }])
      .limit(100);
    // Corrections from the phone that are still waiting, counted per tab. A
    // report with one is always listed, and listed first, however old it is.
    const waiting = await db('field_entry_corrections as c').join('field_entries as e', 'e.entry_id', 'c.entry_id')
      .where('c.status', 'pending').select('c.entry_id', 'e.review_status');
    const correctionCounts = {};
    waiting.forEach((w) => { correctionCounts[w.review_status] = (correctionCounts[w.review_status] || 0) + 1; });
    const withCorrection = new Set(waiting.filter((w) => w.review_status === status).map((w) => w.entry_id));
    const missing = [...withCorrection].filter((id) => !entries.some((e) => e.entry_id === id));
    if (missing.length && !one) entries.push(...await load().whereIn('e.entry_id', missing));
    entries = [...entries.filter((e) => withCorrection.has(e.entry_id)), ...entries.filter((e) => !withCorrection.has(e.entry_id))];
    const corrections = await fieldPeople.pendingCorrections([...withCorrection]);
    const photos = entries.length
      ? await db('field_photos').whereIn('entry_id', entries.map((e) => e.entry_id)).select('photo_id', 'entry_id', 'width', 'height', 'shows_people', 'kind').orderBy('created_at')
      : [];
    // Names of people served are private. They are read from the database
    // only for an admin; any other role gets P-0142 numbers and counts.
    const showNames = req.staffUser.role === 'admin';
    await fieldPeople.addReviewDetails(entries, { names: showNames });
    for (const entry of entries) {
      // A receipt sits under its own heading, apart from photos that could go on a page.
      entry.receipts = photos.filter((p) => p.entry_id === entry.entry_id && p.kind === 'receipt');
      entry.photos = photos.filter((p) => p.entry_id === entry.entry_id && p.kind !== 'receipt');
      entry.corrections = corrections.filter((c) => c.entry_id === entry.entry_id).map((c) => ({ ...c, rows: correctionRows(entry, c.fields) }));
      entry.heading = entry.record_type
        ? RECORD_LABELS[entry.record_type === 'visit' && entry.entry_type === 'business_metrics' ? 'visit_monthly' : entry.record_type]
        : (ENTRY_TYPES[entry.entry_type] || {}).label || entry.entry_type;
      entry.figures = entry.record_type
        ? recordFigures(entry)
        : Object.entries(FIGURES).filter(([key]) => entry[key] !== null && entry[key] !== undefined).map(([key, label]) => ({ label, value: count(entry[key]) }));
    }
    // One line of totals on the Approved tab: what the approved reports add up to.
    let totals = null;
    if (status === 'approved') {
      const [people, money] = await Promise.all([results.headline(), results.spending()]);
      totals = { peopleNamed: count(people.peopleNamed), peopleHeadcount: count(people.peopleHeadcount), schoolFees: sbd(money.schoolFees), schoolSupplies: sbd(money.schoolSupplies), rawMaterials: sbd(money.rawMaterials), wages: sbd(money.wages) };
    }
    // Why: The page can hold private names, so the browser keeps no copy of it.
    res.set('Cache-Control', 'no-store');
    res.render('admin/review', {
      title: 'Review Queue | SR&C staff', description: 'Approve or reject field reports.', noindex: true,
      entries, status, statuses: STATUSES, entryTypes: ENTRY_TYPES, showNames, totals, sbd, correctionCounts,
      // Why: Every role may open the queue (Kyle, 3 Dec 2026); deciding needs an admin, as before (services/adminNav.js).
      canDecide: req.staffUser.role === 'admin',
      notice: NOTICES[req.query.notice] || null,
    });
  } catch (error) {
    next(error);
  }
});

// Approve, reject or move back to review. Approving is what makes a report count in
// the public results (services/results.js reads approved rows on every page load).
router.post('/:entryId/:decision', staffAuth.requireRole('admin'), async (req, res, next) => {
  try {
    const { entryId, decision } = req.params;
    const newStatus = { approve: 'approved', reject: 'rejected', reopen: 'pending' }[decision];
    // Only the three listed decisions and a well-formed id go further.
    if (!newStatus || !UUID.test(entryId)) return res.status(404).render('public/message', { title: 'Not found', description: 'That report does not exist.', noindex: true, heading: 'Report not found', body: 'Go back to the Review Queue and choose a listed report.' });
    // The decision and its change-log entry are saved together, so every
    // approval that changes public numbers shows who made it.
    await db.transaction(async (trx) => {
      const changed = await trx('field_entries').where({ entry_id: entryId.toLowerCase() }).update({ review_status: newStatus });
      // No log line when no report matched: the log only records changes that happened.
      if (changed) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: `field_entry_${decision}`, target_type: 'field_entry', target_key: entryId.toLowerCase(), details: {} });
    });
    // Moving a report back to review has no message of its own, so the notice is left empty.
    res.redirect(`/admin/review?notice=${newStatus === 'pending' ? '' : newStatus}`);
  } catch (error) {
    next(error);
  }
});

// Accept or dismiss a correction sent from the phone (the "Two versions"
// screen in the field app). Accepting writes the changed items to the report
// and keeps the before and after in the Audit Log; dismissing changes nothing.
router.post('/corrections/:correctionId/:decision', staffAuth.requireRole('admin'), async (req, res, next) => {
  try {
    const { correctionId, decision } = req.params;
    // Why: The work is in fieldPeople.decideCorrection, which also refuses a
    // correction that was already decided or no longer fits the report.
    if (!['accept', 'dismiss'].includes(decision) || !UUID.test(correctionId)) return res.status(404).render('public/message', { title: 'Not found', description: 'That correction does not exist.', noindex: true, heading: 'Correction not found', body: 'Go back to the Review Queue and choose a listed correction.' });
    const outcome = await fieldPeople.decideCorrection(correctionId.toLowerCase(), decision, req.staffUser.staff_user_id);
    const notice = outcome === 'done' ? (decision === 'accept' ? 'correction_accepted' : 'correction_dismissed') : `correction_${outcome}`;
    // Back to the tab the reviewer was on.
    const tab = STATUSES[req.body.status] ? req.body.status : 'pending';
    res.redirect(`/admin/review?status=${tab}&notice=${notice}`);
  } catch (error) {
    next(error);
  }
});

module.exports = router;

// Field photos are private until consent is recorded and a page uses them,
// so they are only served to signed-in staff.
module.exports.photos = express.Router().get('/:photoId', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    if (!UUID.test(req.params.photoId)) return res.sendStatus(404);
    const photo = await db('field_photos').where({ photo_id: req.params.photoId.toLowerCase() }).first('bytes');
    if (!photo) return res.sendStatus(404);
    // Why private: only the staff member's own browser may keep the photo, for an hour.
    res.set('Cache-Control', 'private, max-age=3600');
    res.type('image/jpeg').send(photo.bytes);
  } catch (error) {
    next(error);
  }
});
