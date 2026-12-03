// The staff areas around the overview. Each area that is not built yet shows
// a plain page saying which Trello card builds it. The card's pull request
// replaces that page with the real route and sets `built: true` in
// services/adminNav.js.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const { NAV, navFor, roleFor, editRoleFor } = require('../../services/adminNav');
const { overdueIds } = require('../../services/responseDeadline');
const { canUseAdmin } = require('../../services/staffAccounts');

const router = express.Router();

// Why: One access check for every /admin address, before any area's own
// route runs. The areas' own role checks still apply on top of this.
router.use('/admin', (req, res, next) => {
  if (!req.staffUser) return next();
  const path = (req.baseUrl + req.path).replace(/\/+$/, '') || '/admin';
  const role = req.staffUser.role;
  // Why: A field-only account has no place in the list of admin levels, and
  // "undefined < 3" is false, so without this line it would be let through to /admin.
  if (!canUseAdmin(role)) return res.status(403).render('public/message', { title: 'Access denied', description: 'This staff account cannot open that page.', noindex: true, heading: 'Access denied', body: 'Ask an administrator if you need access to this page.' });
  // Why: Every role may open every page; a change (POST and the rest) needs the role it needed before.
  const reading = req.method === 'GET' || req.method === 'HEAD';
  // Why: One line at the top of each page tells a viewer it is read only. My account is theirs to change.
  res.locals.viewOnly = role === 'viewer' && !path.startsWith('/admin/account');
  // Today (/admin) is not in the area lookup, so it is checked here: anyone
  // reads it, only an admin changes it.
  if (path === '/admin') return reading ? next() : staffAuth.requireRole('admin')(req, res, next);
  return staffAuth.requireRole(reading ? roleFor(path) : editRoleFor(path))(req, res, next);
});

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
    res.locals.adminCounts.uniToScore = Number((await db('university_applications').where({ status: 'to_score' }).count({ n: 'application_id' }).first()).n); // University board: applications waiting for scores.
    next();
  } catch (err) {
    next(err);
  }
});

// One plain page per area that is not built yet, behind the role that area will need.
for (const area of NAV.filter((a) => !a.built)) {
  router.get(area.path, staffAuth.requireRole(area.role), (req, res) => {
    res.render('admin/coming-soon', { title: `${area.label} | SR&C staff`, description: area.plan.summary, noindex: true, area });
  });
}

module.exports = router;
