// The "confirm your password" step before sensitive actions (services/reauth.js).
const express = require('express');
const staffAuth = require('../../services/staffAuth');
const reauth = require('../../services/reauth');
const lockout = require('../../services/loginLockout');

const router = express.Router();

const render = (res, next, error, status = 200) => res.status(status).render('admin/confirm-password', {
  title: 'Confirm your password | SR&C staff', description: 'Confirm your password to continue.', noindex: true, next, error,
});

// Shows 'Confirm your password' before a risky action (see services/reauth.js).
router.get('/', staffAuth.requireRole('viewer'), (req, res) => {
  res.set('Cache-Control', 'no-store');
  render(res, reauth.safeNext(req.query.next), null);
});

// Checks the password, marks the session as recently confirmed (10 minutes) and returns
// to the safe `next` address. Wrong passwords count towards the account lockout.
router.post('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const back = reauth.safeNext(req.body.next);
    const password = typeof req.body.password === 'string' ? req.body.password.slice(0, 1024) : '';
    // Why: A wrong password here counts toward the account lockout, so a
    // stolen session cannot be used to guess the password without limit.
    if (lockout.isLocked(req.staffUser) || !(await staffAuth.verifyPassword(password, req.staffUser.password_hash))) {
      if (!lockout.isLocked(req.staffUser)) await lockout.recordFailure(req.staffUser);
      return render(res, back, 'That password was not accepted.', 401);
    }
    reauth.markConfirmed(req.session);
    res.redirect(back);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
