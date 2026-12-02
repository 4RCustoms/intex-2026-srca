// Keep login and admin route handlers together so every staff URL uses the same account rules.
const express = require('express'); // Use the app's existing Express router for staff pages.
const rateLimit = require('express-rate-limit'); // Reuse the already-installed limiter to slow repeated password guesses.
const { randomBytes } = require('node:crypto'); // Generate unknown-account work without storing a dummy credential.
const db = require('../../db/knex'); // Read staff accounts and admin overview counts from PostgreSQL.
const staffAuth = require('../../services/staffAuth'); // Centralize password, TOTP and role checks.
const decoys = require('../../services/decoys'); // Record sign-in attempts with a honey staff account.

// Limit repeated sign-in failures per network address while keeping successful users out of the lockout count.
const loginLimit = rateLimit({ // Keep the sign-in endpoint's abuse control explicit and easy to review.
  windowMs: 15 * 60 * 1000, // Reset failed attempts after fifteen minutes.
  limit: 8, // Allow a small number of mistakes before asking the visitor to wait.
  standardHeaders: true, // Tell clients when the temporary limit resets.
  legacyHeaders: false, // Avoid sending obsolete rate-limit headers.
  skipSuccessfulRequests: true, // Count failures rather than punishing staff who sign in correctly.
}); // Finish configuring the login rate limiter.

// Create the staff router after its shared limit and services are ready.
const router = express.Router(); // Keep admin routes mountable before the public-site fallback.

// After sign-in, staff who came from the field app go back to it. Only this
// one address is accepted, so the login page cannot send anyone elsewhere.
const loginNext = (value) => (value === '/field/' ? '/field/' : null);

// Render the sign-in form without caching credential fields or account details.
router.get('/login', (req, res) => { // Let logged-in staff return to the admin page directly.
  res.locals.loginNext = loginNext(req.query.next);
  if (req.staffUser) return res.redirect(res.locals.loginNext || '/admin'); // Avoid showing a redundant sign-in form to authenticated staff.
  res.set('Cache-Control', 'no-store'); // Keep the login response out of shared browser and proxy caches.
  // Why: A honey cookie that grants nothing; a changed value is recorded (services/decoys.js).
  res.cookie(decoys.HONEY_COOKIE.name, decoys.HONEY_COOKIE.value, { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 });
  res.render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: null, values: { email: '' } }); // Render only a generic, empty login form.
}); // Finish the no-store sign-in form route.

// Verify email, password and authenticator code before generating a staff session.
router.post('/login', loginLimit, async (req, res, next) => { // Authenticate every factor on the server before granting access.
  try { // Route database or crypto errors through Express's normal error handler.
    res.set('Cache-Control', 'no-store'); // Prevent browsers from retaining a credential submission response.
    res.locals.loginNext = loginNext(req.body.next);
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''; // Normalize the account name to match provisioning.
    const password = typeof req.body.password === 'string' ? req.body.password : ''; // Reject unexpected form types without coercing objects.
    const code = typeof req.body.totp_code === 'string' ? req.body.totp_code.trim() : ''; // Read only a scalar six-digit authenticator code.
    // Why: A honey account has no staff row, so the normal checks below refuse it with
    // the usual message; recording first lets admins see the probe. A save failure
    // must not change the sign-in reply.
    // Why: Only a bot fills the hidden "website" field on the sign-in form. Refuse with the
    // usual message, without checking the password, and record it for admins.
    if (req.body.website) {
      await decoys.record(decoys.LOGIN_TRAP_EVENT, 'POST').catch(() => console.error('Decoy event could not be saved'));
      return res.status(401).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'Those sign-in details were not accepted.', values: { email: email.slice(0, 254) } });
    }
    if (decoys.isHoneyAccount(email)) await decoys.record(decoys.HONEY_ACCOUNT_EVENT, 'POST').catch(() => console.error('Decoy event could not be saved'));
    if (email.length > 254 || password.length > 1024) return res.status(400).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'Enter your staff email, password and authenticator code.', values: { email: email.slice(0, 254) } }); // Bound submitted input before database and crypto work.
    const staffUser = email ? await db('staff_users').where({ email }).first() : null; // Look up the staff identity without exposing whether it exists.
    const passwordMatches = staffUser ? await staffAuth.verifyPassword(password, staffUser.password_hash) : await staffAuth.hashPassword(randomBytes(32).toString('hex')).then(() => false); // Spend comparable password-hash work for unknown emails.
    let matchedCounter = null; // Default to denying MFA when a secret cannot be read.
    try { // Make malformed ciphertext fail closed while preserving a generic login error.
      const secret = staffUser?.totp_secret_ciphertext ? staffAuth.decryptTotpSecret(staffUser.totp_secret_ciphertext) : 'JBSWY3DPEHPK3PXP'; // Use a public dummy factor when the account is unknown.
      matchedCounter = staffAuth.matchingTotpCounter(secret, code); // Verify the submitted code even for unknown users to reduce timing differences.
    } catch { // Treat missing encryption keys and damaged secrets as failed authentication.
      matchedCounter = null; // Do not reveal whether the MFA secret could be decrypted.
    } // Finish handling decryption or malformed-code failures uniformly.
    const authenticated = Boolean(!decoys.isHoneyAccount(email) && staffUser && staffUser.is_active && staffUser.totp_enabled && passwordMatches && matchedCounter); // Require an active account, password and enrolled MFA factor.
    if (!authenticated) return res.status(401).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'Those sign-in details were not accepted.', values: { email: email.slice(0, 254) } }); // Use one message for every failed factor.
    const consumedCodes = await db('staff_users').where({ staff_user_id: staffUser.staff_user_id, is_active: true, totp_enabled: true }).andWhere((query) => query.whereNull('last_totp_counter').orWhere('last_totp_counter', '<', matchedCounter)).update({ last_totp_counter: matchedCounter }); // Atomically reject authenticator codes already used for another login.
    if (consumedCodes !== 1) return res.status(401).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'Those sign-in details were not accepted.', values: { email: email.slice(0, 254) } }); // Treat an already-used code like any other sign-in failure.
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve())); // Rotate the session ID to prevent session fixation after sign-in.
    req.session.staffUserId = staffUser.staff_user_id; // Store only the database account ID in the server-side session.
    await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve())); // Persist the authenticated session before redirecting.
    res.redirect(res.locals.loginNext || '/admin'); // Send staff to the protected dashboard (or back to the field app) after both factors pass.
  } catch (error) { // Keep unexpected failures out of the public response.
    next(error); // Let the app's generic error handler record the technical failure.
  } // Finish the submitted-credential route after success or failure is resolved.
}); // Finish the login route registration.

// End an authenticated staff session through a same-site form submission.
router.post('/logout', staffAuth.requireRole('viewer'), (req, res, next) => { // Require a valid staff session before logging it out.
  req.session.destroy((error) => { // Remove the server-side record so its ID cannot be reused.
    if (error) return next(error); // Preserve session-store failures for the error handler.
    res.clearCookie('srca.sid', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' }); // Remove the opaque browser identifier after the server session ends.
    res.redirect('/login'); // Return staff to the sign-in page.
  }); // Finish the server-side logout before redirecting.
}); // Finish the protected logout route registration.

// Sidebar data, then one page per staff area (see routes/admin/workspaces.js).
router.use(require('./workspaces'));
router.use('/admin/data', require('./data'));
router.use('/admin/contacts', require('./contacts')); // People who have written to SRCA, one row each.

// The overview. The counts were loaded for the sidebar, so they are not
// queried again here.
router.get('/admin', staffAuth.requireRole('viewer'), (req, res) => {
  res.render('admin/index', { title: 'Today | SR&C staff', description: 'Staff overview for SR&C.', noindex: true, metrics: res.locals.adminCounts });
});

// Why: Give authenticated staff a route for consent records on public photos and stories.
router.use('/admin/review', require('./review')); // Field reports waiting for approval.
router.use('/admin/field-photos', require('./review').photos); // Photos sent from the field app, staff only.
router.use('/admin/consent', require('./consent')); // Why: Keep media permission actions inside the private admin area.
// Keep inquiry detail handlers in their own file so the CRM can grow without mixing into sign-in logic.
router.use('/admin/inquiries', require('./inquiries')); // Mount list, detail, notes, contacts, status and owner actions under the same staff prefix.
// Why: Admins review what the decoy URLs caught (see services/decoys.js).
router.use('/admin/security', require('./security'));
// Staff Accounts, My account and the Audit Log (admins, except My account).
router.use('/admin/users', require('./users'));
router.use('/admin/account', require('./account'));
router.use('/admin/audit', require('./audit'));
// Why: Not under /admin, because the person opening a setup link is not signed in yet.
router.use(require('./accountSetup'));

router.use('/admin/media', require('./media')); // Photo library and uploads for pages and posts.
// Pages, blog posts and their editor.
router.use('/admin', require('./cms'));

// Export the configured router for app.js to mount before public routes.
module.exports = router; // Keep routing separate from the public-site implementation.
