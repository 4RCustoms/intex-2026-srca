// Sign-in for the field app, kept apart from the admin session on purpose.
//
// - Its own cookie, sent only to /field addresses, so the browser never offers
//   it to /admin, and admin pages never read it.
// - Email and password only. Field staff work on low-cost phones with no
//   authenticator app; the admin sign-in at /login keeps its code.
// - One sign-in per phone. It lasts FIELD_DAYS and is renewed whenever the
//   phone talks to the server, so in practice staff sign in once. It ends when
//   they sign out, or when an admin deactivates them, changes their role,
//   resets their password or ends that phone (see revokeAllFor, revokeOne and
//   staffAccounts.endSessions).
// - Only employee and admin accounts may use it (staffAccounts.canUseField).
// - The admin 8-hour session does not work in the field app either.

const crypto = require('crypto');
const db = require('../db/knex');
const staffAuth = require('./staffAuth');
const lockout = require('./loginLockout');
const { browserLabel } = require('./signInAudit');
const { canUseField } = require('./staffAccounts');

// Why 400: browsers cap a cookie's life at 400 days, so a longer number would
// only pretend.
const FIELD_DAYS = 400;
const FIELD_MS = FIELD_DAYS * 24 * 3600 * 1000;
// Why: Renewing on every request would write to the database on every upload.
const RENEW_AFTER_MS = 3600 * 1000;
const COOKIE = 'srca.field';
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

function cookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/field', maxAge: FIELD_MS };
}

function readToken(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== COOKIE) continue;
    // Why: A cookie we did not write (a stray % sign) must read as signed out, not crash.
    try { return decodeURIComponent(rest.join('=')); } catch { return ''; }
  }
  return '';
}

// Password check with the same rules as /login: comparable work for unknown
// emails, and the account lockout after repeated failures.
//
// Every refusal has the same reason, 'invalid'. Why: there is no authenticator
// code here, so the password is the whole secret. Any different answer for a
// right password (locked, wrong kind of account) would tell a guesser the
// password is right, and the lock would stop nothing. `why` is only for the
// Audit Log; it is never shown on the page.
async function authenticate(email, password) {
  const staffUser = email ? (await db('staff_users').where({ email }).first()) || null : null;
  const passwordOk = staffUser
    ? await staffAuth.verifyPassword(password, staffUser.password_hash)
    : await staffAuth.hashPassword(crypto.randomBytes(32).toString('hex')).then(() => false);
  const refuse = (why) => ({ ok: false, reason: 'invalid', why, staffUser });
  if (!staffUser) return refuse(null);
  // While locked, every try is refused the same way, right password or not.
  if (lockout.isLocked(staffUser)) return refuse('locked');
  if (!passwordOk || !staffUser.is_active) {
    await lockout.recordFailure(staffUser);
    return refuse(staffUser.is_active ? 'password' : 'inactive');
  }
  // An editor or viewer with the right password: not counted as a failed try.
  if (!canUseField(staffUser.role)) return refuse('field_role');
  await lockout.recordSuccess(staffUser);
  return { ok: true, staffUser };
}

// Starts a sign-in for this phone. The audit row is written in the same
// transaction, so there is never a sign-in the Audit Log does not show.
async function create(staffUserId, req) {
  const token = crypto.randomBytes(32).toString('base64url');
  const device = browserLabel(req.get('user-agent'));
  const now = new Date();
  const sessionId = await db.transaction(async (trx) => {
    const [row] = await trx('field_sessions')
      .insert({ token_hash: hash(token), staff_user_id: staffUserId, device_label: device, last_used_at: now, expires_at: new Date(now.getTime() + FIELD_MS) })
      .returning('field_session_id');
    await trx('staff_audit_events').insert({ staff_user_id: staffUserId, action: 'sign_in_field', target_type: 'staff_user', target_key: String(staffUserId), details: { device } });
    return row.field_session_id;
  });
  // Old rows are only clutter: an expired or revoked token never works.
  db('field_sessions').where('expires_at', '<', new Date(Date.now() - 7 * 24 * 3600 * 1000)).del().catch(() => {});
  return { token, sessionId };
}

// Who this token belongs to, or null. Checked against the database on every
// request, so ending a sign-in or switching an account off applies at once.
async function lookup(token) {
  if (typeof token !== 'string' || !token || token.length > 100) return null;
  const row = await db('field_sessions as f')
    .join('staff_users as s', 's.staff_user_id', 'f.staff_user_id')
    .where({ 'f.token_hash': hash(token), 's.is_active': true })
    .whereNull('f.revoked_at')
    .where('f.expires_at', '>', new Date())
    .first('s.*', 'f.field_session_id', 'f.last_used_at as field_last_used_at');
  if (!row || !canUseField(row.role)) return null;
  const { field_session_id: sessionId, field_last_used_at: lastUsed, ...staffUser } = row;
  let renew = false;
  if (!lastUsed || Date.now() - new Date(lastUsed).getTime() > RENEW_AFTER_MS) {
    const now = new Date();
    // Why: revoked_at is checked again, so a renewal can never undo an "End" pressed a moment ago.
    await db('field_sessions').where({ field_session_id: sessionId }).whereNull('revoked_at').update({ last_used_at: now, expires_at: new Date(now.getTime() + FIELD_MS) });
    renew = true;
  }
  return { staffUser, sessionId, renew };
}

// Sends the same cookie again with a fresh 400-day life.
function renewCookie(res, token) {
  res.cookie(COOKIE, token, cookieOptions());
}

// The Sign out button: ends this one sign-in.
async function revokeCurrent(token) {
  if (typeof token !== 'string' || !token || token.length > 100) return;
  await db('field_sessions').where({ token_hash: hash(token) }).whereNull('revoked_at').update({ revoked_at: db.fn.now() });
}

// Ends every phone of one person. Returns how many were ended.
async function revokeAllFor(staffUserId, trx = db) {
  return trx('field_sessions').where({ staff_user_id: staffUserId }).whereNull('revoked_at').update({ revoked_at: trx.fn.now() });
}

// Ends one phone. Returns its row, or null if it was not signed in any more.
async function revokeOne(sessionId, trx = db) {
  const [row] = await trx('field_sessions')
    .where({ field_session_id: sessionId })
    .whereNull('revoked_at')
    .where('expires_at', '>', new Date())
    .update({ revoked_at: trx.fn.now() })
    .returning(['field_session_id', 'staff_user_id', 'device_label']);
  return row || null;
}

// Phones signed in now, for those people (null = everyone), newest use first.
async function listFor(staffIds = null) {
  const query = db('field_sessions')
    .whereNull('revoked_at')
    .where('expires_at', '>', new Date())
    .select('field_session_id', 'staff_user_id', 'device_label', 'created_at', 'last_used_at')
    .orderByRaw('last_used_at DESC NULLS LAST, created_at DESC');
  if (staffIds) query.whereIn('staff_user_id', staffIds);
  return query;
}

module.exports = { COOKIE, FIELD_DAYS, cookieOptions, readToken, authenticate, create, lookup, renewCookie, revokeCurrent, revokeAllFor, revokeOne, listFor };
