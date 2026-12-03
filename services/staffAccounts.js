// Shared rules for the Staff Accounts page, the My account page and the
// one-time setup link. Kept here so the three routes cannot drift apart.
const { createHash, randomBytes } = require('node:crypto');
const db = require('../db/knex');
const passwordPolicy = require('./passwordPolicy');

// "employee" is a field-only account: it signs in to the field app with an
// email and password and can never open the admin side.
const ROLES = ['admin', 'editor', 'viewer', 'employee'];
const ROLE_LABELS = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer', employee: 'Field employee' };
// Who may sign in at /login (the admin side).
const canUseAdmin = (role) => role === 'admin' || role === 'editor' || role === 'viewer';
// Who may sign in at /field/login. Editors and viewers do office work only.
const canUseField = (role) => role === 'employee' || role === 'admin';
// Why: Long enough to pass on by text or email the same day; short enough that a forgotten link stops working.
const SETUP_LINK_HOURS = 24;
// Why: A new account has no password until its owner sets one. This value can
// never match, because verifyPassword only accepts the scrypt format.
const NO_PASSWORD = 'not-set';

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

// Why: 32 random bytes cannot be guessed; only the hash is saved.
function newSetupToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token), expiresAt: new Date(Date.now() + SETUP_LINK_HOURS * 60 * 60 * 1000) };
}

// The address to send. In production it uses the site's own address, never
// the request's Host header, so a forged header cannot change the link.
function setupUrl(req, token) {
  const base = process.env.NODE_ENV === 'production' ? (process.env.SITE_URL || 'https://solomonrise.org').replace(/\/$/, '') : `${req.protocol}://${req.get('host')}`;
  return `${base}/account-setup/${token}`;
}

// Returns a message for the person, or null when the password is acceptable.
function passwordProblem(password, confirmation, { email = '', fullName = '' } = {}) {
  if (typeof password !== 'string' || password.length < 12) return 'Use at least 12 characters.';
  if (password.length > 1024) return 'Use no more than 1024 characters.';
  if (password !== confirmation) return 'The two passwords do not match.';
  const lower = password.toLowerCase();
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && lower.includes(local)) return 'Do not use your email address in your password.';
  if (String(fullName).toLowerCase().split(/\s+/).some((part) => part.length >= 4 && lower.includes(part))) return 'Do not use your name in your password.';
  if (/^(.)\1+$/.test(password)) return 'Do not repeat one character.';
  // Why: The setup link and My account refuse the same common and easy-to-guess
  // passwords as tools/create-staff-user.js (services/passwordPolicy.js).
  return passwordPolicy.check(password, { email, fullName });
}

function cleanEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Why: Signing someone out everywhere is the only way to make a role change,
// deactivation or password change apply at once on every device.
// Field sign-ins end too, always, even when keepSid keeps the browser the
// person is using now: a phone that may be lost must not stay signed in after
// a password change. The UPDATE is written here, not through fieldSessions,
// because that file needs canUseField from this one.
async function endSessions(staffUserId, keepSid = null, trx = db) {
  await trx('field_sessions').where({ staff_user_id: staffUserId }).whereNull('revoked_at').update({ revoked_at: trx.fn.now() });
  const query = trx('staff_sessions').whereRaw("(sess::jsonb->>'staffUserId')::int = ?", [staffUserId]);
  if (keepSid) query.whereNot('sid', keepSid);
  return query.del();
}

// Why: The site must always have someone who can manage staff.
async function activeAdminCount(trx = db) {
  const row = await trx('staff_users').where({ role: 'admin', is_active: true, totp_enabled: true }).count({ n: 'staff_user_id' }).first();
  return Number(row.n);
}

// One line in the audit log. Never stores a password, token or code.
function audit(trx, staffUserId, action, targetKey, details = {}) {
  return trx('staff_audit_events').insert({ staff_user_id: staffUserId, action, target_type: 'staff_user', target_key: String(targetKey), details: JSON.stringify(details) });
}

module.exports = { ROLES, ROLE_LABELS, canUseAdmin, canUseField, SETUP_LINK_HOURS, NO_PASSWORD, hashToken, newSetupToken, setupUrl, passwordProblem, cleanEmail, validEmail, endSessions, activeAdminCount, audit };
