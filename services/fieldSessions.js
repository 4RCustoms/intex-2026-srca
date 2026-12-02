// Sign-in for the field app, kept apart from the admin session on purpose.
//
// - Its own cookie, sent only to /field addresses, so the browser never offers
//   it to /admin, and admin pages never read it.
// - Its own lifetime: FIELD_HOURS from sign-in, not extended by use. Staff
//   away from signal for longer keep their reports on the phone and sign in
//   again to send them.
// - The admin 8-hour session does not work in the field app either.
// Uses the same staff accounts and the same password + authenticator check
// as the admin sign-in.

const crypto = require('crypto');
const db = require('../db/knex');
const staffAuth = require('./staffAuth');

const FIELD_HOURS = 72;
const COOKIE = 'srca.field';
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

function cookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/field', maxAge: FIELD_HOURS * 3600 * 1000 };
}

function readToken(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return decodeURIComponent(rest.join('='));
  }
  return '';
}

// Password and authenticator check, the same rules as /login: one generic
// failure, comparable work for unknown emails, and each code used only once.
async function authenticate(email, password, code) {
  const staffUser = email ? await db('staff_users').where({ email }).first() : null;
  const passwordOk = staffUser
    ? await staffAuth.verifyPassword(password, staffUser.password_hash)
    : await staffAuth.hashPassword(crypto.randomBytes(32).toString('hex')).then(() => false);
  let counter = null;
  try {
    const secret = staffUser?.totp_secret_ciphertext ? staffAuth.decryptTotpSecret(staffUser.totp_secret_ciphertext) : 'JBSWY3DPEHPK3PXP';
    counter = staffAuth.matchingTotpCounter(secret, code);
  } catch {
    counter = null;
  }
  if (!(staffUser && staffUser.is_active && staffUser.totp_enabled && passwordOk && counter)) return null;
  const used = await db('staff_users')
    .where({ staff_user_id: staffUser.staff_user_id, is_active: true, totp_enabled: true })
    .andWhere((q) => q.whereNull('last_totp_counter').orWhere('last_totp_counter', '<', counter))
    .update({ last_totp_counter: counter });
  return used === 1 ? staffUser : null;
}

async function create(staffUserId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + FIELD_HOURS * 3600 * 1000);
  await db('field_sessions').insert({ token_hash: hash(token), staff_user_id: staffUserId, expires_at: expiresAt });
  // Old rows are only clutter: an expired or revoked token never works.
  db('field_sessions').where('expires_at', '<', new Date(Date.now() - 7 * 24 * 3600 * 1000)).del().catch(() => {});
  return { token, expiresAt };
}

// The signed-in staff member for this request, or null.
async function lookup(req) {
  const token = readToken(req);
  if (!token || token.length > 100) return null;
  const row = await db('field_sessions as f')
    .join('staff_users as s', 's.staff_user_id', 'f.staff_user_id')
    .where({ 'f.token_hash': hash(token), 's.is_active': true })
    .whereNull('f.revoked_at')
    .where('f.expires_at', '>', new Date())
    .first('s.*', 'f.expires_at as field_expires_at');
  return row || null;
}

async function revoke(req) {
  const token = readToken(req);
  if (token) await db('field_sessions').where({ token_hash: hash(token) }).update({ revoked_at: db.fn.now() });
}

module.exports = { COOKIE, FIELD_HOURS, authenticate, create, lookup, revoke, cookieOptions };
