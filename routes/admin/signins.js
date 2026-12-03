// Sign-in activity: failed sign-ins to real accounts and sign-ins from new
// browsers (see services/signInAudit.js). Every role reads it (Kyle, 3 Dec 2026);
// opens are recorded in the audit log.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.

const router = express.Router();

// Why: Plain words for the fixed reason codes saved by services/signInAudit.js.
const REASONS = { password: 'Wrong password', code: 'Wrong or expired authenticator code', code_reused: 'Authenticator code already used', locked: 'Account locked', inactive: 'Account disabled', field_only: 'Field account tried the admin sign-in', field_role: 'Office account tried the field app' };

// Read only: the page lists events and changes nothing, so it has no form and no CSRF token.
// Why limit 100: the page is for spotting recent trouble; older events stay in the audit log.
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Sign-in activity'), async (req, res, next) => {
  try {
    const events = await db('staff_audit_events as a')
      .join('staff_users as s', 's.staff_user_id', 'a.staff_user_id')
      .whereIn('a.action', ['sign_in_failed', 'sign_in_new_device'])
      .select('a.action', 'a.details', 'a.created_at', 's.full_name', 's.email')
      .orderBy('a.created_at', 'desc')
      .limit(100);
    res.render('admin/signins', { title: 'Sign-in activity | Security | SR&C staff', description: 'Failed and new-browser staff sign-ins.', noindex: true, events, reasons: REASONS });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
