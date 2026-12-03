// The page a one-time setup link opens (see routes/admin/users.js). The
// person is not signed in: the link's token is their proof. They choose a
// password and add the authenticator, then sign in normally at /login.
const express = require('express');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const accounts = require('../../services/staffAccounts');
const recoveryCodes = require('../../services/recoveryCodes');

const router = express.Router();

// Why: Tokens cannot be guessed, but slow down anyone who tries.
const setupLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

const PAGE = { title: 'Set up your staff account | SR&C', description: 'Choose a password and add the authenticator.', noindex: true };

async function personFor(token) {
  if (typeof token !== 'string' || token.length > 100) return null;
  return db('staff_users').where({ setup_token_hash: accounts.hashToken(token), is_active: true }).andWhere('setup_expires_at', '>', db.fn.now()).first();
}

function groups(secret) {
  return secret.match(/.{1,4}/g).join(' ');
}

// Why: Made on the server as an inline SVG, so the secret never goes to an
// outside QR service and the page needs no script.
function qrSvg(otpauth) {
  return QRCode.toString(otpauth, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#123C46', light: '#FFFFFF' } });
}

function invalid(res) {
  res.status(404).render('admin/account-setup', { ...PAGE, state: 'invalid' });
}

// Headers for every setup-link page; see the Why note inside.
router.use('/account-setup', (req, res, next) => {
  // Why: The token is in the address; keep it out of caches and out of Referer headers sent to other sites.
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});

// Shows the setup form for a valid link, with the QR code and the setup key.
router.get('/account-setup/:token', setupLimit, async (req, res, next) => {
  try {
    const person = await personFor(req.params.token);
    if (!person) return invalid(res);
    // Why: Make the authenticator secret once per link, so reloading the page
    // does not change the code the person has already scanned.
    let secret;
    if (person.setup_totp_ciphertext) secret = staffAuth.decryptTotpSecret(person.setup_totp_ciphertext);
    else {
      secret = staffAuth.generateTotpSecret();
      await db('staff_users').where({ staff_user_id: person.staff_user_id }).update({ setup_totp_ciphertext: staffAuth.encryptTotpSecret(secret) });
    }
    res.render('admin/account-setup', { ...PAGE, state: 'form', person, secret: groups(secret), otpauth: staffAuth.provisioningUri(person.email, secret), qr: await qrSvg(staffAuth.provisioningUri(person.email, secret)), error: null });
  } catch (err) {
    next(err);
  }
});

// Finishes setup: checks the password rules and the authenticator code, then saves both
// in one update that also clears the link, so it can only be used once.
router.post('/account-setup/:token', setupLimit, async (req, res, next) => {
  try {
    const person = await personFor(req.params.token);
    if (!person || !person.setup_totp_ciphertext) return invalid(res);
    const secret = staffAuth.decryptTotpSecret(person.setup_totp_ciphertext);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmation = typeof req.body.password_confirm === 'string' ? req.body.password_confirm : '';
    const code = typeof req.body.totp_code === 'string' ? req.body.totp_code.trim() : '';
    let error = accounts.passwordProblem(password, confirmation, { email: person.email, fullName: person.full_name });
    const counter = error ? null : staffAuth.matchingTotpCounter(secret, code);
    if (!error && !counter) error = 'That authenticator code did not match. Check the app shows SR&C and try the newest code.';
    if (error) return res.status(400).render('admin/account-setup', { ...PAGE, state: 'form', person, secret: groups(secret), otpauth: staffAuth.provisioningUri(person.email, secret), qr: await qrSvg(staffAuth.provisioningUri(person.email, secret)), error });

    const passwordHash = await staffAuth.hashPassword(password);
    const finished = await db.transaction(async (trx) => {
      // Why: Match the token hash again inside the update, so a link can only be used once.
      const count = await trx('staff_users').where({ staff_user_id: person.staff_user_id, setup_token_hash: person.setup_token_hash, is_active: true }).update({
        password_hash: passwordHash,
        totp_secret_ciphertext: person.setup_totp_ciphertext,
        totp_enabled: true,
        last_totp_counter: counter,
        password_changed_at: trx.fn.now(),
        setup_token_hash: null,
        setup_expires_at: null,
        setup_totp_ciphertext: null,
        updated_at: trx.fn.now(),
      });
      if (count !== 1) return false;
      // Why: After a reset, any old sign-in (maybe on a lost phone) must stop working.
      await accounts.endSessions(person.staff_user_id, null, trx);
      await accounts.audit(trx, person.staff_user_id, 'staff_setup_completed', person.staff_user_id);
      return true;
    });
    if (!finished) return invalid(res);
    // Why: New codes at every setup, shown once, so a lost phone never means a
    // lost account. Setting up again replaces the old codes.
    const codes = await recoveryCodes.issue(person.staff_user_id);
    res.set('Cache-Control', 'no-store');
    res.render('admin/account-setup', { ...PAGE, state: 'done', codes });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
