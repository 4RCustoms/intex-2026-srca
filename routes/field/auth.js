// Field app sign-in, sign-out and "who am I". Mounted with no path by
// routes/field/index.js, so every route here is written with its full address.
// The rules (email and password only, 400 days, renewed on use, who may sign
// in) live in services/fieldSessions.js.

const express = require('express');
const rateLimit = require('express-rate-limit');
const fieldSessions = require('../../services/fieldSessions');
const signInAudit = require('../../services/signInAudit');

const router = express.Router();

// API calls need the field app's own sign-in; the admin session is not
// accepted here, and a field sign-in never opens admin. A signed-out phone
// gets 401 in JSON, keeps its reports and shows "Sign in to send" instead of
// being redirected.
async function requireStaff(req, res, next) {
  try {
    const token = fieldSessions.readToken(req);
    const found = await fieldSessions.lookup(token);
    if (!found) return res.status(401).json({ error: 'Sign in to send reports.' });
    req.staffUser = found.staffUser;
    req.fieldSessionId = found.sessionId;
    res.set('Cache-Control', 'no-store');
    // Why: The browser forgets a cookie after 400 days, so hand it a fresh one while the phone is in use.
    if (found.renew) fieldSessions.renewCookie(res, token);
    next();
  } catch (error) {
    next(error);
  }
}

// Why: 10 tries per 15 minutes per address slows guessing from one place; the
// account lockout (services/loginLockout.js) covers guessing from many.
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });

// hours is only for the sign-in page from before this change; remove it once
// the new page (which reads days) is merged.
const renderLogin = (res, status, error, email = '') => {
  res.set('Cache-Control', 'no-store');
  res.status(status).render('field/login', { error, email, days: fieldSessions.FIELD_DAYS, hours: fieldSessions.FIELD_DAYS * 24 });
};

// The field sign-in page. Already signed in? Go straight to the app.
router.get('/field/login', async (req, res, next) => {
  try {
    if (await fieldSessions.lookup(fieldSessions.readToken(req))) return res.redirect('/field/');
    renderLogin(res, 200, null);
  } catch (error) {
    next(error);
  }
});

// Email and password. Any authenticator code sent by an old copy of the page
// is ignored. No CSRF token: that check covers /admin, and this cookie is
// SameSite=Strict. Every refusal of a real account is written to the audit log
// with a fixed reason word, never the password.
router.post('/field/login', loginLimit, async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof req.body.password === 'string' ? req.body.password.slice(0, 1024) : '';
    const result = await fieldSessions.authenticate(email, password);
    if (!result.ok) {
      const person = result.staffUser;
      if (result.reason === 'role') {
        await signInAudit.recordFailure(person, 'field_role', req);
        return renderLogin(res, 403, 'This account cannot use the field app. Ask an SR&C admin for a field account.', email);
      }
      if (result.reason === 'locked') {
        await signInAudit.recordFailure(person, 'locked', req);
        return renderLogin(res, 423, 'This account is locked for a few minutes after too many failed sign-ins. Try again later, or ask an admin.', email);
      }
      if (person) await signInAudit.recordFailure(person, person.is_active ? 'password' : 'inactive', req);
      return renderLogin(res, 401, 'Those sign-in details were not accepted.', email);
    }
    const { token } = await fieldSessions.create(result.staffUser.staff_user_id, req);
    res.cookie(fieldSessions.COOKIE, token, fieldSessions.cookieOptions());
    res.redirect(303, '/field/');
  } catch (error) {
    next(error);
  }
});

// Ends this phone's field sign-in. Saved reports stay on the phone. Safe to
// repeat: a phone that is already signed out still gets 204.
async function logout(req, res, next) {
  try {
    await fieldSessions.revokeCurrent(fieldSessions.readToken(req));
    const { maxAge, ...options } = fieldSessions.cookieOptions();
    res.clearCookie(fieldSessions.COOKIE, options);
    res.set('Cache-Control', 'no-store');
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}
router.post('/field/logout', logout);
// Why: Phones still running the old app call this address.
router.post('/field/api/logout', logout);

// Who is signed in on this phone (200 or 401). The app calls this each time it
// opens, so it always sends the cookie again to keep the sign-in alive.
router.get('/field/api/me', requireStaff, (req, res) => {
  fieldSessions.renewCookie(res, fieldSessions.readToken(req));
  res.json({ staff_user_id: req.staffUser.staff_user_id, name: req.staffUser.full_name, role: req.staffUser.role });
});

module.exports = { router, requireStaff };
