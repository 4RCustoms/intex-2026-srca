// My account: every staff member can change their own password here.
// Needs the current password and a fresh authenticator code, so someone who
// finds an unlocked, signed-in laptop cannot lock the owner out.
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const accounts = require('../../services/staffAccounts');

const router = express.Router();
const viewer = staffAuth.requireRole('viewer');
// Why: Stops guessing the current password from a signed-in session.
const changeLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

// Draws My account. The page is never cached because it holds a password form.
function render(req, res, { status = 200, error = null, saved = false } = {}) {
  res.set('Cache-Control', 'no-store');
  res.status(status).render('admin/account', {
    title: 'My account | SR&C staff',
    description: 'Change your staff password.',
    noindex: true,
    me: req.staffUser,
    roleLabel: accounts.ROLE_LABELS[req.staffUser.role],
    error,
    saved,
  });
}

// My account, for every role (/admin/account).
router.get('/', viewer, (req, res) => render(req, res, { saved: req.query.saved === '1' }));

// Change your own password: current password + authenticator code + the password rules.
// Rate-limited to 10 tries per 15 minutes.
router.post('/password', viewer, changeLimit, async (req, res, next) => {
  try {
    const me = req.staffUser;
    const current = typeof req.body.current_password === 'string' ? req.body.current_password : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmation = typeof req.body.password_confirm === 'string' ? req.body.password_confirm : '';
    const code = typeof req.body.totp_code === 'string' ? req.body.totp_code.trim() : '';

    const currentOk = current.length <= 1024 && await staffAuth.verifyPassword(current, me.password_hash);
    let counter = null;
    try {
      counter = staffAuth.matchingTotpCounter(staffAuth.decryptTotpSecret(me.totp_secret_ciphertext), code);
    } catch {
      counter = null;
    }
    // Why: One message for either factor, the same as the sign-in page.
    if (!currentOk || !counter) return render(req, res, { status: 400, error: 'Your current password or authenticator code was not accepted.' });
    const problem = accounts.passwordProblem(password, confirmation, { email: me.email, fullName: me.full_name });
    if (problem) return render(req, res, { status: 400, error: problem });
    if (await staffAuth.verifyPassword(password, me.password_hash)) return render(req, res, { status: 400, error: 'Choose a password different from your current one.' });

    const passwordHash = await staffAuth.hashPassword(password);
    const changed = await db.transaction(async (trx) => {
      // Why: Uses the code once, like sign-in does, so a watched code cannot be replayed.
      const count = await trx('staff_users')
        .where({ staff_user_id: me.staff_user_id })
        .andWhere((q) => q.whereNull('last_totp_counter').orWhere('last_totp_counter', '<', counter))
        .update({ password_hash: passwordHash, last_totp_counter: counter, password_changed_at: trx.fn.now(), updated_at: trx.fn.now() });
      if (count !== 1) return false;
      // Why: Anyone signed in with the old password, on any other device, is signed out.
      await accounts.endSessions(me.staff_user_id, req.sessionID, trx);
      await accounts.audit(trx, me.staff_user_id, 'staff_password_changed', me.staff_user_id);
      return true;
    });
    if (!changed) return render(req, res, { status: 400, error: 'That authenticator code was already used. Wait for the next code and try again.' });
    res.redirect('/admin/account?saved=1');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
