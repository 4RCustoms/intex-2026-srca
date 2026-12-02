// Active sessions: who is signed in, where, and since when, with one button
// per person to sign them out everywhere. Admins only. Why: if a laptop is
// lost or a password leaks, an admin can end that person's sessions at once
// instead of waiting up to 8 hours for them to run out.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const sessionTimeout = require('../../services/sessionTimeout');
const reauth = require('../../services/reauth'); // Why: Ask for the password again before ending someone's sessions.

const router = express.Router();

// Why: staff_sessions is written by connect-pg-simple; the staff member's ID
// is inside its JSON, so read it with Postgres' JSON operators.
const staffIdSql = "(sess->>'staffUserId')::int";

router.get('/', staffAuth.requireRole('admin'), async (req, res, next) => {
  try {
    const now = Date.now();
    const rows = await db('staff_sessions as ss')
      .join('staff_users as u', 'u.staff_user_id', db.raw(staffIdSql))
      .where('ss.expire', '>', db.fn.now())
      .select('ss.sid', 'ss.sess', 'u.staff_user_id', 'u.full_name', 'u.email', 'u.role');
    // Why: A session past the idle or 8-hour limit ends on its next request, so it is not "active".
    const sessions = rows
      .map((r) => ({ ...r, signedInAt: r.sess.signedInAt, lastSeenAt: r.sess.lastSeenAt, browser: r.sess.browser, current: r.sid === req.sessionID }))
      .filter((s) => s.lastSeenAt && now - s.lastSeenAt <= sessionTimeout.IDLE_MS && now - s.signedInAt <= sessionTimeout.MAX_MS)
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    const people = [];
    for (const s of sessions) {
      let person = people.find((p) => p.staff_user_id === s.staff_user_id);
      if (!person) people.push(person = { staff_user_id: s.staff_user_id, full_name: s.full_name, email: s.email, role: s.role, sessions: [] });
      person.sessions.push(s);
    }
    res.render('admin/sessions', { title: 'Active sessions | SR&C staff', description: 'Staff who are signed in now.', noindex: true, people, ended: req.query.ended === '1' });
  } catch (err) {
    next(err);
  }
});

router.post('/:staffUserId/end', staffAuth.requireRole('admin'), reauth.requireRecentPassword, async (req, res, next) => {
  const staffUserId = /^\d+$/.test(req.params.staffUserId) ? Number(req.params.staffUserId) : null;
  if (!staffUserId) return res.redirect('/admin/sessions');
  try {
    const ended = await db('staff_sessions').whereRaw(`${staffIdSql} = ?`, [staffUserId]).del();
    // Why: Record who ended whose sessions; it is a security action others may ask about.
    await db('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'sessions_ended', target_type: 'staff_user', target_key: String(staffUserId), details: { sessions: ended } });
    // Why: An admin who ends their own sessions has just signed themself out.
    if (staffUserId === req.staffUser.staff_user_id) return res.redirect('/login');
    res.redirect('/admin/sessions?ended=1');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
