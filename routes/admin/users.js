// Staff Accounts: who can sign in and what they can do. Admins only.
// New people get a one-time setup link (services/staffAccounts.js); an admin
// never sets or sees anyone's password. Removing someone deactivates the
// account, so their name stays on the audit log.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const accounts = require('../../services/staffAccounts');
const reauth = require('../../services/reauth');
const { isHoneyAccount } = require('../../services/decoys');

const router = express.Router();
const admin = staffAuth.requireRole('admin');

const MESSAGES = {
  role: 'Role changed. They were signed out so the new role applies at once.',
  deactivated: 'Account deactivated. They were signed out everywhere and cannot sign in.',
  reactivated: 'Account turned back on. Send them a setup link if they no longer know their password.',
};
const ERRORS = {
  self: 'You cannot change your own role or deactivate yourself. Ask another admin.',
  lastAdmin: 'This is the last admin. Make someone else an admin first.',
  missing: 'That account was not found.',
};

// The status shown for an account, worked out from its active flag and setup link.
function statusOf(row) {
  if (!row.is_active) return 'Deactivated';
  if (!row.totp_enabled) return row.setup_expires_at && new Date(row.setup_expires_at) > new Date() ? 'Waiting for setup' : 'Setup link expired';
  if (row.setup_token_hash && new Date(row.setup_expires_at) > new Date()) return 'Active · reset link sent';
  return 'Active';
}

// Draws the Staff Accounts page; used by the list and by every form that needs to show an error.
async function render(req, res, { status = 200, error = null, values = {} } = {}) {
  const rows = await db('staff_users')
    .select('staff_user_id', 'full_name', 'email', 'role', 'is_active', 'totp_enabled', 'setup_token_hash', 'setup_expires_at', 'password_changed_at', 'created_at')
    .orderBy([{ column: 'is_active', order: 'desc' }, { column: 'full_name' }]);
  res.status(status).render('admin/users', {
    title: 'Staff Accounts | SR&C staff',
    description: 'Who can sign in and what they can do.',
    noindex: true,
    staff: rows.map((row) => ({ ...row, status: statusOf(row), isSelf: row.staff_user_id === req.staffUser.staff_user_id })),
    roles: accounts.ROLES,
    roleLabels: accounts.ROLE_LABELS,
    setupHours: accounts.SETUP_LINK_HOURS,
    notice: MESSAGES[req.query.done] || null,
    error: error || ERRORS[req.query.error] || null,
    values,
  });
}

// Why: The link is shown once, on this page, and never stored in plain text.
function showLink(req, res, person, token, isNew) {
  res.set('Cache-Control', 'no-store');
  res.render('admin/users-link', {
    title: 'Setup link | SR&C staff',
    description: 'One-time setup link for a staff account.',
    noindex: true,
    person,
    isNew,
    link: accounts.setupUrl(req, token),
    hours: accounts.SETUP_LINK_HOURS,
  });
}

// The account id from the address, as a whole number, or null.
function idParam(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Staff Accounts list (/admin/users). Admins only.
router.get('/', admin, async (req, res, next) => {
  try {
    await render(req, res);
  } catch (err) {
    next(err);
  }
});

// Add someone: checks the name, email and role, refuses duplicates and the honey
// (decoy) addresses, creates the account with no password, and shows a one-time setup link.
router.post('/', admin, async (req, res, next) => {
  try {
    const fullName = typeof req.body.full_name === 'string' ? req.body.full_name.trim() : '';
    const email = accounts.cleanEmail(req.body.email);
    const role = accounts.ROLES.includes(req.body.role) ? req.body.role : null;
    const values = { full_name: fullName.slice(0, 120), email: email.slice(0, 254), role: role || 'viewer' };
    let error = null;
    if (!fullName || fullName.length > 120) error = 'Enter their name (up to 120 characters).';
    else if (!accounts.validEmail(email)) error = 'Enter an email address like name@example.org.';
    else if (isHoneyAccount(email)) error = 'That email is reserved and cannot be used for a real account.';
    else if (!role) error = 'Choose a role.';
    else if (await db('staff_users').where({ email }).first()) error = 'There is already an account with that email.';
    if (error) return render(req, res, { status: 400, error, values });

    const setup = accounts.newSetupToken();
    const person = await db.transaction(async (trx) => {
      const [row] = await trx('staff_users').insert({
        email,
        full_name: fullName,
        role,
        password_hash: accounts.NO_PASSWORD,
        totp_enabled: false,
        setup_token_hash: setup.hash,
        setup_expires_at: setup.expiresAt,
      }).returning(['staff_user_id', 'full_name', 'email', 'role']);
      await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_created', row.staff_user_id, { role });
      return row;
    });
    showLink(req, res, person, setup.token, true);
  } catch (err) {
    next(err);
  }
});

// Change role, deactivate and reactivate share these checks.
async function changeAccount(req, res, next, change) {
  try {
    const id = idParam(req);
    if (!id) return res.redirect('/admin/users?error=missing');
    if (id === req.staffUser.staff_user_id) return res.redirect('/admin/users?error=self');
    const outcome = await db.transaction(async (trx) => {
      // Why: Lock the admin rows so two admins demoting each other at once cannot leave no admin.
      await trx.raw("SELECT staff_user_id FROM staff_users WHERE role = 'admin' FOR UPDATE");
      const person = await trx('staff_users').where({ staff_user_id: id }).first();
      if (!person) return 'missing';
      return change(trx, person);
    });
    if (outcome === 'missing' || outcome === 'lastAdmin') return res.redirect(`/admin/users?error=${outcome}`);
    res.redirect(`/admin/users?done=${outcome}`);
  } catch (err) {
    next(err);
  }
}

// Why: Removing the only working admin would lock everyone out of this page.
async function wouldRemoveLastAdmin(trx, person) {
  return person.role === 'admin' && person.is_active && person.totp_enabled && (await accounts.activeAdminCount(trx)) <= 1;
}

// Why: Changing who can do what, or locking someone out, asks for the password again (#66).
router.post('/:id/role', admin, reauth.requireRecentPassword, (req, res, next) => changeAccount(req, res, next, async (trx, person) => {
  const role = accounts.ROLES.includes(req.body.role) ? req.body.role : null;
  if (!role || role === person.role) return 'role';
  if (role !== 'admin' && await wouldRemoveLastAdmin(trx, person)) return 'lastAdmin';
  await trx('staff_users').where({ staff_user_id: person.staff_user_id }).update({ role, updated_at: trx.fn.now() });
  await accounts.endSessions(person.staff_user_id, null, trx);
  await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_role_changed', person.staff_user_id, { from: person.role, to: role });
  return 'role';
}));

// Deactivate: needs a recent password check (reauth), then signs the person out everywhere.
router.post('/:id/deactivate', admin, reauth.requireRecentPassword, (req, res, next) => changeAccount(req, res, next, async (trx, person) => {
  if (!person.is_active) return 'deactivated';
  if (await wouldRemoveLastAdmin(trx, person)) return 'lastAdmin';
  // Why: Cancel any setup link too, so a deactivated person cannot finish setup later.
  await trx('staff_users').where({ staff_user_id: person.staff_user_id }).update({ is_active: false, setup_token_hash: null, setup_expires_at: null, setup_totp_ciphertext: null, updated_at: trx.fn.now() });
  await accounts.endSessions(person.staff_user_id, null, trx);
  await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_deactivated', person.staff_user_id);
  return 'deactivated';
}));

// Turn back on: the person signs in with their existing password and authenticator.
router.post('/:id/reactivate', admin, (req, res, next) => changeAccount(req, res, next, async (trx, person) => {
  if (person.is_active) return 'reactivated';
  await trx('staff_users').where({ staff_user_id: person.staff_user_id }).update({ is_active: true, updated_at: trx.fn.now() });
  await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_reactivated', person.staff_user_id);
  return 'reactivated';
}));

// A new setup link: for someone who never finished setup, forgot their
// password or lost their phone. Their current password and authenticator
// keep working until they use the link. Admins can send one to themselves.
router.post('/:id/setup-link', admin, async (req, res, next) => {
  try {
    const id = idParam(req);
    const person = id && await db('staff_users').where({ staff_user_id: id, is_active: true }).first();
    if (!person) return res.redirect('/admin/users?error=missing');
    const setup = accounts.newSetupToken();
    await db.transaction(async (trx) => {
      await trx('staff_users').where({ staff_user_id: id }).update({ setup_token_hash: setup.hash, setup_expires_at: setup.expiresAt, setup_totp_ciphertext: null, updated_at: trx.fn.now() });
      await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_setup_link_issued', id);
    });
    showLink(req, res, person, setup.token, false);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
