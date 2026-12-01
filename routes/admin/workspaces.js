// The staff areas around the overview. Each area that is not built yet shows
// a plain page saying which Trello card builds it. The card's pull request
// replaces that page with the real route and sets `built: true` in
// services/adminNav.js.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const { NAV, navFor } = require('../../services/adminNav');
const { overdueIds } = require('../../services/responseDeadline');

const router = express.Router();

// Everything under /admin shares the sidebar, so load its links and counts
// once here. Skipped when nobody is signed in: the role check below sends
// them to /login.
router.use('/admin', async (req, res, next) => {
  if (!req.staffUser) return next();
  try {
    const [inquiries, overdue, entries, approved] = await Promise.all([
      db('inquiries').where({ status: 'new' }).whereNull('archived_at').count({ n: 'inquiry_id' }).first(),
      overdueIds(),
      db('field_entries').where({ review_status: 'pending' }).count({ n: 'entry_id' }).first(),
      db('field_entries').where({ review_status: 'approved' }).count({ n: 'entry_id' }).first(),
    ]);
    res.locals.adminNav = navFor(req.staffUser.role);
    res.locals.adminCounts = { newInquiries: Number(inquiries.n), overdueInquiries: overdue.length, pendingEntries: Number(entries.n), approvedEntries: Number(approved.n) };
    next();
  } catch (err) {
    next(err);
  }
});

for (const area of NAV.filter((a) => !a.built)) {
  router.get(area.path, staffAuth.requireRole(area.role), (req, res) => {
    res.render('admin/coming-soon', { title: `${area.label} | SR&C staff`, description: area.plan.summary, noindex: true, area });
  });
}

module.exports = router;
