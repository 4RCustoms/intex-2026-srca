// Active sessions: who is signed in, where, and since when, with one button
// per person to sign them out everywhere. Every role reads it; only admins
// end a session. Why: if a laptop is
// lost or a password leaks, an admin can end that person's sessions at once
// instead of waiting up to 8 hours for them to run out.
// Field phones are listed here too (services/fieldSessions.js). A field
// sign-in lasts 400 days and renews on use, so for a lost phone the "End"
// button on this page is the only thing that stops it.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.
const sessionTimeout = require('../../services/sessionTimeout');
const reauth = require('../../services/reauth'); // Why: Ask for the password again before ending someone's sessions.
const fieldSessions = require('../../services/fieldSessions');

const router = express.Router();

// Why: staff_sessions is written by connect-pg-simple; the staff member's ID
// is inside its JSON, so read it with Postgres' JSON operators.
const staffIdSql = "(sess->>'staffUserId')::int";

router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Active sessions'), async (req, res, next) => {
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
    // Grouped by person, because the End button signs a person out everywhere,
    // not one browser at a time.
    const people = [];
    for (const s of sessions) {
      let person = people.find((p) => p.staff_user_id === s.staff_user_id);
      if (!person) people.push(person = { staff_user_id: s.staff_user_id, full_name: s.full_name, email: s.email, role: s.role, sessions: [], phones: [] });
      person.sessions.push(s);
    }
    // Field phones, one row per sign-in. Someone with only a phone signed in
    // (every field employee) is listed too, after the people in the admin side.
    const phones = await fieldSessions.listFor(null);
    const missing = [...new Set(phones.map((f) => f.staff_user_id))].filter((id) => !people.some((p) => p.staff_user_id === id));
    const owners = missing.length ? await db('staff_users').whereIn('staff_user_id', missing).select('staff_user_id', 'full_name', 'email', 'role') : [];
    for (const phone of phones) {
      let person = people.find((p) => p.staff_user_id === phone.staff_user_id);
      if (!person) {
        const owner = owners.find((o) => o.staff_user_id === phone.staff_user_id);
        if (!owner) continue;
        people.push(person = { ...owner, sessions: [], phones: [] });
      }
      person.phones.push(phone);
    }
    res.render('admin/sessions', { title: 'Active sessions | Security | SR&C staff', description: 'Staff who are signed in now.', noindex: true, people, ended: req.query.ended === '1' });
  } catch (err) {
    next(err);
  }
});

// Sign one person out everywhere. Admins only, and the password is asked for
// again first, so a laptop left signed in cannot be used to sign other staff out.
router.post('/:staffUserId/end', staffAuth.requireRole('admin'), reauth.requireRecentPassword, async (req, res, next) => {
  const staffUserId = /^\d+$/.test(req.params.staffUserId) ? Number(req.params.staffUserId) : null;
  if (!staffUserId) return res.redirect('/admin/sessions');
  try {
    // Why: One transaction, so the sign-ins never end without the audit row that says who ended them.
    await db.transaction(async (trx) => {
      const ended = await trx('staff_sessions').whereRaw(`${staffIdSql} = ?`, [staffUserId]).del();
      // Why: "Everywhere" includes their phones in the field app.
      const fieldEnded = await fieldSessions.revokeAllFor(staffUserId, trx);
      // Why: Record who ended whose sessions; it is a security action others may ask about.
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'sessions_ended', target_type: 'staff_user', target_key: String(staffUserId), details: { sessions: ended, field_sessions: fieldEnded } });
    });
    // Why: An admin who ends their own sessions has just signed themself out.
    if (staffUserId === req.staffUser.staff_user_id) return res.redirect('/login');
    res.redirect('/admin/sessions?ended=1');
  } catch (err) {
    next(err);
  }
});

// End one phone's field sign-in (a lost or shared phone) and leave the
// person's other phones and admin sessions alone.
router.post('/field/:sessionId/end', staffAuth.requireRole('admin'), reauth.requireRecentPassword, async (req, res, next) => {
  const sessionId = /^\d{1,9}$/.test(req.params.sessionId) ? Number(req.params.sessionId) : null;
  if (!sessionId) return res.redirect('/admin/sessions');
  try {
    await db.transaction(async (trx) => {
      const phone = await fieldSessions.revokeOne(sessionId, trx);
      // Why: Already ended (a double click, or two admins): nothing changed, so nothing to record.
      if (!phone) return;
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'field_session_ended', target_type: 'staff_user', target_key: String(phone.staff_user_id), details: { field_session_id: phone.field_session_id, device: phone.device_label } });
    });
    res.redirect('/admin/sessions?ended=1');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
