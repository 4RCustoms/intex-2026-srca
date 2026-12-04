// Staff Accounts: who can sign in and what they can do. Every role reads it;
// only admins change it.
// Office accounts (admin, editor, viewer) get a one-time setup link
// (services/staffAccounts.js); an admin never sets or sees their password.
// Field employees are different: they have no email on their phone and no
// authenticator app, so an admin types their starting password here and tells
// them in person. It is stored only as a hash and never shown again.
// Removing someone deactivates the account, so their name stays on the audit log.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const accounts = require('../../services/staffAccounts');
const reauth = require('../../services/reauth');
const { isHoneyAccount } = require('../../services/decoys');
const email = require('../../services/email');

const router = express.Router();
// Why: Every route that changes an account goes through this gate. Only the list is open to every role.
const admin = staffAuth.requireRole('admin');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.

const MESSAGES = {
  role: 'Role changed. They were signed out.',
  deactivated: 'Account deactivated. They were signed out everywhere and cannot sign in.',
  roleOffice: 'Role changed. They need a setup link before they can sign in at /login: press "New setup link" in their row.',
  reactivated: 'Account turned back on. If they no longer know their password, send a setup link or reset it.',
  employee: 'Field account created. Tell them their email and password; they sign in at /field/.',
  password: 'Password reset. Their phones were signed out.',
};
const ERRORS = {
  self: 'You cannot change your own role or deactivate yourself. Ask another admin.',
  lastAdmin: 'This is the last admin. Make someone else an admin first.',
  missing: 'That account was not found.',
  notEmployee: 'Only a field employee has a password set here. Use a setup or reset link for everyone else.',
  employeeLink: 'Field employees do not use setup links. Use "Reset password" in their row.',
  again: 'Nothing was changed. Reset the password again now.',
};

// The status shown for an account, worked out from its active flag and setup link.
function statusOf(row) {
  if (!row.is_active) return 'Deactivated';
  // Why: A field employee has no authenticator, so "no authenticator" does not mean unfinished.
  // "Needs a password" is someone who never finished setup and was then made an employee.
  if (row.role === 'employee') return row.password_hash === accounts.NO_PASSWORD ? 'Needs a password' : 'Active';
  if (!row.totp_enabled) return row.setup_expires_at && new Date(row.setup_expires_at) > new Date() ? 'Waiting for setup' : 'Setup link expired';
  if (row.setup_token_hash && new Date(row.setup_expires_at) > new Date()) return 'Active · reset link sent';
  return 'Active';
}

// Draws the Staff Accounts page; used by the list and by every form that needs to show an error.
async function render(req, res, { status = 200, error = null, values = {} } = {}) {
  const rows = await db('staff_users')
    .select('staff_user_id', 'full_name', 'email', 'role', 'is_active', 'totp_enabled', 'setup_token_hash', 'setup_expires_at', 'password_changed_at', 'created_at', 'password_hash')
    // Why: Active accounts first, then by name, so the people who can sign in are at the top.
    .orderBy([{ column: 'is_active', order: 'desc' }, { column: 'full_name' }]);
  res.status(status).render('admin/users', {
    title: 'Accounts | SR&C staff',
    description: 'Who can sign in and what they can do.',
    noindex: true,
    // Why: password_hash and the link hash are read only to work out the status; they never reach the page.
    staff: rows.map(({ password_hash, setup_token_hash, ...row }) => ({ ...row, status: statusOf({ ...row, password_hash, setup_token_hash }), isSelf: row.staff_user_id === req.staffUser.staff_user_id })),
    roles: accounts.ROLES,
    officeRoles: accounts.ROLES.filter(accounts.canUseAdmin),
    roleLabels: accounts.ROLE_LABELS,
    setupHours: accounts.SETUP_LINK_HOURS,
    notice: MESSAGES[req.query.done] || null,
    error: error || ERRORS[req.query.error] || null,
    values,
  });
}

// Sends an account email if the email service offers it (services/email.js).
// Why the check: the helper arrives with the email work; without it nothing is
// sent and the page says so. A failed email never undoes the account change.
async function sendMail(message) {
  if (typeof email.sendAccountEmail !== 'function') return false;
  try {
    return Boolean((await email.sendAccountEmail(message)).sent);
  } catch {
    return false;
  }
}

// Why: The link is shown once, on this page, and never stored in plain text.
async function showLink(req, res, person, token, isNew) {
  const link = accounts.setupUrl(req, token);
  const emailed = await sendMail({ to: person.email, fullName: person.full_name, kind: 'setup_link', link });
  // Why: This page holds a working setup link, so no browser or proxy may keep a copy.
  res.set('Cache-Control', 'no-store');
  res.render('admin/users-link', {
    title: 'Setup link | SR&C staff',
    description: 'One-time setup link for a staff account.',
    noindex: true,
    person,
    isNew,
    link,
    emailed,
    emailOff: typeof email.ready !== 'function' || !email.ready(), // Why: "Not switched on" and "SES refused it" send the admin to different places.
    hours: accounts.SETUP_LINK_HOURS,
  });
}

// The account id from the address, as a whole number, or null.
function idParam(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Staff Accounts list (/admin/users). Every role; opens are recorded.
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Accounts'), async (req, res, next) => {
  try {
    await render(req, res);
  } catch (err) {
    next(err);
  }
});

// Add someone: checks the name, email and role, refuses duplicates and the honey
// (decoy) addresses. An office account is created with no password and gets a
// one-time setup link. A field employee is created with the password the admin typed.
router.post('/', admin, async (req, res, next) => {
  try {
    const fullName = typeof req.body.full_name === 'string' ? req.body.full_name.trim() : '';
    const address = accounts.cleanEmail(req.body.email);
    const role = accounts.ROLES.includes(req.body.role) ? req.body.role : null;
    // Why: After an error the form is drawn again with what was typed, cut to the lengths the checks allow.
    const values = { full_name: fullName.slice(0, 120), email: address.slice(0, 254), role: role || 'viewer' };
    let error = null;
    if (!fullName || fullName.length > 120) error = 'Enter their name (up to 120 characters).';
    else if (!accounts.validEmail(address)) error = 'Enter an email address like name@example.org.';
    else if (isHoneyAccount(address)) error = 'That email is reserved and cannot be used for a real account.';
    else if (!role) error = 'Choose a role.';
    else if (await db('staff_users').where({ email: address }).first()) error = 'There is already an account with that email.';
    // Why: values never carries the password, so the two boxes come back empty after an error.
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmation = typeof req.body.password_confirm === 'string' ? req.body.password_confirm : '';
    if (!error && role === 'employee') error = accounts.passwordProblem(password, confirmation, { email: address, fullName });
    if (error) return render(req, res, { status: 400, error, values });

    if (role === 'employee') {
      const passwordHash = await staffAuth.hashPassword(password);
      // Why one transaction: the account and its audit row are saved together, so no account exists without a record of who made it.
      await db.transaction(async (trx) => {
        const [row] = await trx('staff_users').insert({
          email: address,
          full_name: fullName,
          role,
          password_hash: passwordHash,
          totp_enabled: false,
          password_changed_at: trx.fn.now(),
        }).returning(['staff_user_id']);
        await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_created', row.staff_user_id, { role });
      });
      // Why: The email only says the account is ready and where the app is. The password is never emailed.
      await sendMail({ to: address, fullName, kind: 'field_ready' });
      return res.redirect('/admin/users?done=employee');
    }

    const setup = accounts.newSetupToken();
    const person = await db.transaction(async (trx) => {
      const [row] = await trx('staff_users').insert({
        email: address,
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
    await showLink(req, res, person, setup.token, true);
  } catch (err) {
    next(err);
  }
});

// Change role, deactivate and reactivate share these checks.
async function changeAccount(req, res, next, change) {
  try {
    const id = idParam(req);
    if (!id) return res.redirect('/admin/users?error=missing');
    // Why: An admin cannot change their own role or deactivate themselves. Another admin has to do it.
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
  // Why: The password is kept either way. Becoming a field employee also cancels any
  // setup link, so a field-only account cannot finish an office setup later.
  const cancelLink = role === 'employee' ? { setup_token_hash: null, setup_expires_at: null, setup_totp_ciphertext: null } : {};
  await trx('staff_users').where({ staff_user_id: person.staff_user_id }).update({ role, ...cancelLink, updated_at: trx.fn.now() });
  // Why: endSessions also ends the person's field sign-ins, so a phone signed in under the old role stops at once.
  await accounts.endSessions(person.staff_user_id, null, trx);
  await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_role_changed', person.staff_user_id, { from: person.role, to: role });
  // Why: An employee has no authenticator, so an office role is no use to them until they finish a setup link.
  return person.role === 'employee' && !person.totp_enabled ? 'roleOffice' : 'role';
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

// Turn back on: the person signs in with their existing password (and authenticator,
// for office accounts). Field sign-ins ended at deactivation stay ended.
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
    // Why: Only an active account gets a link. A deactivated one has to be turned back on first.
    const person = id && await db('staff_users').where({ staff_user_id: id, is_active: true }).first();
    if (!person) return res.redirect('/admin/users?error=missing');
    // Why: A setup link ends in an authenticator, which a field employee never has.
    if (person.role === 'employee') return res.redirect('/admin/users?error=employeeLink');
    const setup = accounts.newSetupToken();
    await db.transaction(async (trx) => {
      await trx('staff_users').where({ staff_user_id: id }).update({ setup_token_hash: setup.hash, setup_expires_at: setup.expiresAt, setup_totp_ciphertext: null, updated_at: trx.fn.now() });
      await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_setup_link_issued', id);
    });
    await showLink(req, res, person, setup.token, false);
  } catch (err) {
    next(err);
  }
});

// Why not reauth.requireRecentPassword as it is: that sends the admin away to
// confirm their own password and drops the form, then returns to this page
// with no message. An admin cutting off a lost phone would believe it was
// done. This sends them back with a notice that says it was not.
function recentPasswordOrSayAgain(req, res, next) {
  if (reauth.isRecent(req.session)) return next();
  res.redirect(`/admin/confirm-password?next=${encodeURIComponent('/admin/users?error=again')}`);
}

// Reset a field employee's password: the admin types a new one and tells them.
// Asks for the admin's own password first (reauth). Every phone of that person
// is signed out in the same transaction, so a lost phone stops working at once.
router.post('/:id/password', admin, recentPasswordOrSayAgain, async (req, res, next) => {
  try {
    const id = idParam(req);
    const person = id && await db('staff_users').where({ staff_user_id: id, is_active: true }).first();
    if (!person) return res.redirect('/admin/users?error=missing');
    if (person.role !== 'employee') return res.redirect('/admin/users?error=notEmployee');
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmation = typeof req.body.password_confirm === 'string' ? req.body.password_confirm : '';
    const problem = accounts.passwordProblem(password, confirmation, { email: person.email, fullName: person.full_name });
    if (problem) return render(req, res, { status: 400, error: `Password for ${person.full_name} not changed. ${problem}` });
    const passwordHash = await staffAuth.hashPassword(password);
    const changed = await db.transaction(async (trx) => {
      // Why: Check the role and active flag again inside the update, in case another admin changed them a moment ago.
      const count = await trx('staff_users').where({ staff_user_id: id, is_active: true, role: 'employee' }).update({
        password_hash: passwordHash,
        password_changed_at: trx.fn.now(),
        // Why: A new password is a fresh start; a lock from earlier wrong guesses should not outlive it.
        failed_login_count: 0,
        failed_login_started_at: null,
        locked_until: null,
        updated_at: trx.fn.now(),
      });
      if (count !== 1) return false;
      await accounts.endSessions(id, null, trx);
      await accounts.audit(trx, req.staffUser.staff_user_id, 'staff_password_reset', id);
      return true;
    });
    res.redirect(changed ? '/admin/users?done=password' : '/admin/users?error=missing');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
