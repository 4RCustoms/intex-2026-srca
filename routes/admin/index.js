// Keep login and admin route handlers together so every staff URL uses the same account rules.
const express = require('express'); // Use the app's existing Express router for staff pages.
const rateLimit = require('express-rate-limit'); // Reuse the already-installed limiter to slow repeated password guesses.
const { randomBytes } = require('node:crypto'); // Generate unknown-account work without storing a dummy credential.
const db = require('../../db/knex'); // Read staff accounts and admin overview counts from PostgreSQL.
const staffAuth = require('../../services/staffAuth'); // Centralize password, TOTP and role checks.
const decoys = require('../../services/decoys'); // Record sign-in attempts with a honey staff account.
const canary = require('../../services/canary'); // Record sign-in attempts with the canary contact's address.
const signInAudit = require('../../services/signInAudit'); // Log failed and new-browser sign-ins for admins.
const sessionTimeout = require('../../services/sessionTimeout'); // Start the idle and maximum session clocks at sign-in.
const reauth = require('../../services/reauth'); // Signing in counts as confirming the password for 10 minutes.
const recoveryCodes = require('../../services/recoveryCodes'); // One-time codes for staff who lost their authenticator.
const lockout = require('../../services/loginLockout'); // Lock one account after repeated failures, from any address.
const accounts = require('../../services/staffAccounts'); // Which roles may use the admin side at all.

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
  // Why: Checked against the one allowed address before the form or the redirect uses it.
  res.locals.loginNext = loginNext(req.query.next);
  if (req.staffUser) return res.redirect(res.locals.loginNext || '/admin'); // Avoid showing a redundant sign-in form to authenticated staff.
  res.set('Cache-Control', 'no-store'); // Keep the login response out of shared browser and proxy caches.
  // Why: A honey cookie that grants nothing; a changed value is recorded (services/decoys.js).
  res.cookie(decoys.HONEY_COOKIE.name, decoys.HONEY_COOKIE.value, { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 });
  res.render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: null, values: { email: '' }, notice: req.query.timeout === '1' ? 'You were signed out after 30 minutes without activity, or 8 hours after signing in. Sign in again to continue.' : null }); // Render only a generic, empty login form.
}); // Finish the no-store sign-in form route.

// Why: Field staff are told to "sign in"; send that address to the real page.
router.get('/signin', (req, res) => res.redirect(302, '/login'));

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
    await canary.recordIfCanary(email, 'login'); // Why: Trying a contact's address as a staff sign-in means the contact list was copied.
    if (email.length > 254 || password.length > 1024) return res.status(400).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'Enter your staff email, password and authenticator code.', values: { email: email.slice(0, 254) } }); // Bound submitted input before database and crypto work.
    const staffUser = email ? await db('staff_users').where({ email }).first() : null; // Look up the staff identity without exposing whether it exists.
    const passwordMatches = staffUser ? await staffAuth.verifyPassword(password, staffUser.password_hash) : await staffAuth.hashPassword(randomBytes(32).toString('hex')).then(() => false); // Spend comparable password-hash work for unknown emails.
    // Why: A field employee never gets an admin session, even if the account still has an
    // authenticator from an earlier role. With the right password they are pointed to the
    // field app; this is not a guess, so it does not count towards a lockout. A wrong
    // password, a locked or a switched-off account takes the normal failure path below.
    if (staffUser && !accounts.canUseAdmin(staffUser.role) && passwordMatches && staffUser.is_active && !lockout.isLocked(staffUser)) {
      await signInAudit.recordFailure(staffUser, 'field_only', req);
      return res.status(403).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'This account is for the field app only. Open the field app to sign in.', values: { email: email.slice(0, 254) } });
    }
    let matchedCounter = null; // Default to denying MFA when a secret cannot be read.
    try { // Make malformed ciphertext fail closed while preserving a generic login error.
      const secret = staffUser?.totp_secret_ciphertext ? staffAuth.decryptTotpSecret(staffUser.totp_secret_ciphertext) : 'JBSWY3DPEHPK3PXP'; // Use a public dummy factor when the account is unknown.
      matchedCounter = staffAuth.matchingTotpCounter(secret, code); // Verify the submitted code even for unknown users to reduce timing differences.
    } catch { // Treat missing encryption keys and damaged secrets as failed authentication.
      matchedCounter = null; // Do not reveal whether the MFA secret could be decrypted.
    } // Finish handling decryption or malformed-code failures uniformly.
    // Why: A recovery code is only tried when the password is right and the account usable,
    // so a wrong guess never uses up one of the person's codes.
    const usedRecoveryCode = Boolean(!matchedCounter && staffUser && passwordMatches && staffUser.is_active && staffUser.totp_enabled && !decoys.isHoneyAccount(email) && !lockout.isLocked(staffUser) && recoveryCodes.looksLike(code) && await recoveryCodes.consume(staffUser.staff_user_id, code));
    const authenticated = Boolean(!decoys.isHoneyAccount(email) && staffUser && staffUser.is_active && staffUser.totp_enabled && passwordMatches && (matchedCounter || usedRecoveryCode)); // Require an active account, password and enrolled MFA factor.
    // Why: A locked account is refused even with the right details. Only someone who gave
    // every factor correctly is told it is locked, so a guesser learns nothing.
    if (authenticated && lockout.isLocked(staffUser)) await signInAudit.recordFailure(staffUser, 'locked', req);
    if (authenticated && lockout.isLocked(staffUser)) return res.status(423).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'This account is locked for a few minutes after too many failed sign-ins. Try again later, or ask an admin.', values: { email: email.slice(0, 254) } });
    if (!authenticated) {
      // Why: Count failures against a real, unlocked account; an email was sent to its owner if this one locked it.
      if (staffUser && !lockout.isLocked(staffUser)) await lockout.recordFailure(staffUser);
      // Why: Admins see which factor failed; the visitor still sees one message for all of them.
      if (staffUser) await signInAudit.recordFailure(staffUser, !staffUser.is_active || !staffUser.totp_enabled ? 'inactive' : lockout.isLocked(staffUser) ? 'locked' : !passwordMatches ? 'password' : 'code', req);
      return res.status(401).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'Those sign-in details were not accepted.', values: { email: email.slice(0, 254) } }); // Use one message for every failed factor.
    }
    // Why: A recovery code was already used up above; only authenticator codes need the replay check.
    const consumedCodes = usedRecoveryCode ? 1 : await db('staff_users').where({ staff_user_id: staffUser.staff_user_id, is_active: true, totp_enabled: true }).andWhere((query) => query.whereNull('last_totp_counter').orWhere('last_totp_counter', '<', matchedCounter)).update({ last_totp_counter: matchedCounter }); // Atomically reject authenticator codes already used for another login.
    if (consumedCodes !== 1) await signInAudit.recordFailure(staffUser, 'code_reused', req);
    if (consumedCodes !== 1) return res.status(401).render('admin/login', { title: 'Staff sign in | SR&C', description: 'Sign in to SR&C staff tools.', noindex: true, error: 'Those sign-in details were not accepted.', values: { email: email.slice(0, 254) } }); // Treat an already-used code like any other sign-in failure.
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve())); // Rotate the session ID to prevent session fixation after sign-in.
    req.session.staffUserId = staffUser.staff_user_id; // Store only the database account ID in the server-side session.
    // Why: Both clocks start now: 30 minutes without activity, or 8 hours in all, ends the session.
    sessionTimeout.start(req.session);
    // Why: The password was just checked, so sensitive pages do not ask for it again straight away.
    reauth.markConfirmed(req.session);
    req.session.browser = signInAudit.browserLabel(req.get('user-agent')); // Why: Lets admins tell one person's sessions apart.
    await lockout.recordSuccess(staffUser); // Why: A successful sign-in clears the failure count.
    // Why: Each use of a recovery code is recorded, with how many are left, so admins can see it.
    if (usedRecoveryCode) await db('staff_audit_events').insert({ staff_user_id: staffUser.staff_user_id, action: 'recovery_code_used', target_type: 'staff_user', target_key: String(staffUser.staff_user_id), details: { remaining: await recoveryCodes.remaining(staffUser.staff_user_id) } });
    await signInAudit.checkDevice(req, res, staffUser); // Why: Log a sign-in from a browser this account has not used before.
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
router.use('/admin/confirm-password', require('./confirmPassword')); // Why: Password check before sensitive actions.
router.use('/admin/sessions', require('./sessions')); // Why: Admins see who is signed in and can sign a person out everywhere.
router.use('/admin/sign-ins', require('./signins')); // Why: Admins review failed and new-browser sign-ins.

// The overview. The counts were loaded for the sidebar, so they are not
// queried again here.
router.get('/admin', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const today = await require('../../services/today').load(); // People served and the lines under "Needs attention".
    res.render('admin/index', { title: 'Today | SR&C staff', description: 'Staff overview for SR&C.', noindex: true, metrics: res.locals.adminCounts, today });
  } catch (error) { next(error); }
});

// Why: Give authenticated staff a route for consent records on public photos and stories.
router.use('/admin/review', require('./review')); // Field reports waiting for approval.
router.use('/admin/field-photos', require('./review').photos); // Photos sent from the field app, staff only.
router.use('/admin/consent', require('./consent')); // Why: Keep media permission actions inside the private admin area.
// Keep inquiry detail handlers in their own file so the CRM can grow without mixing into sign-in logic.
router.use('/admin/inquiries', require('./inquiries')); // Mount list, detail, notes, contacts, status and owner actions under the same staff prefix.
// Why: The Security page has two tabs (Megan, 2 Dec 2026): what the decoy URLs
// caught (services/decoys.js), and the Audit Log. The Audit Log is mounted
// first so its paths win; old /admin/audit links redirect to it.
router.use('/admin/security/audit', require('./audit'));
router.use('/admin/security', require('./security'));
// Why 301 and the query kept: an old bookmark with filters opens the same filtered list.
router.use('/admin/audit', (req, res) => res.redirect(301, `/admin/security/audit${req.url === '/' ? '' : req.url.replace(/^\/\?/, '?')}`));
// Staff Accounts and My account (admins, except My account).
router.use('/admin/users', require('./users'));
router.use('/admin/account', require('./account'));
// Why: Not under /admin, because the person opening a setup link is not signed in yet.
router.use(require('./accountSetup'));

router.use('/admin/media', require('./media')); // Photo library and uploads for pages and posts.
router.use('/admin/giving', require('./giving')); // Online giving: the Give page switch and gifts made through it.
router.use('/admin/projects', require('./projects')); // Programs: every project and business, with field activity.
router.use('/admin/businesses', require('./businesses')); // Programs: each business's latest approved figures.
router.use('/admin/university', require('./university')); // University board: problems, applications, scoring, funding milestones.
router.use('/admin/impact', require('./impact')); // Impact: what each pillar adds up to, from approved entries.
router.use('/admin/reports', require('./reports')); // Impact: summaries to share with donors, with a CSV.
router.use('/admin/entries', require('./entries')); // Field Work: every field entry, with filters. Read only.
router.use('/admin/emails', require('./emails')); // People: emails the site sent and whether they went; wording of the automatic ones.
router.use('/admin/menus', require('./menus')); // Website: which published pages are linked in the header and footer.
// Pages, blog posts and their editor.
router.use('/admin', require('./cms'));

// Export the configured router for app.js to mount before public routes.
module.exports = router; // Keep routing separate from the public-site implementation.
