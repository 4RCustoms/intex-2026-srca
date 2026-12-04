// The whole website starts here: public pages, the staff admin site (/admin) and
// the offline field app (/field/) are one Express app.
//
// Where it runs (see docs/ARCHITECTURE.md): visitors reach an AWS Application Load
// Balancer, which holds the HTTPS certificate and forwards each request to one of
// the Elastic Beanstalk EC2 instances. On the instance, Beanstalk's nginx passes it
// to this file, listening on PORT. Data lives in PostgreSQL on Amazon RDS, reached
// through db/knex.js. Settings come from environment variables: Beanstalk
// environment properties in production (secret values copied from AWS Secrets
// Manager), and a local .env file on a developer's computer (read by dotenv below).
//
// The order of app.use() calls below is the order every request passes through:
// security headers, compression, static files, form parsing, the staff session,
// the canonical-address redirect, shared template values, then the routers.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session'); // Use server-side sessions so the browser cookie carries only an opaque identifier.
const PgSession = require('connect-pg-simple')(session); // Persist sign-ins in PostgreSQL so load-balanced instances share them.
const knexConfig = require('./knexfile'); // Reuse the same database connection settings as the app's Knex pool.
const db = require('./db/knex'); // Load only the authenticated account into request-local template data.
const { randomBytes } = require('node:crypto'); // Create disposable development-only session secrets without weakening production.
const org = require('./services/org');
const seo = require('./services/seo');
const { photos, forPillar, forBusiness } = require('./services/photos');
const programs = require('./services/programs');

const app = express();
// The site's public address, used to build canonical links. A trailing slash is removed so paths can be added to it.
const SITE_URL = (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
const sessionSecret = process.env.SESSION_SECRET || (process.env.NODE_ENV === 'production' ? '' : randomBytes(32).toString('hex')); // Keep development convenient while requiring a stable production key.

if (sessionSecret.length < 32) throw new Error('Set SESSION_SECRET to at least 32 characters before starting production.'); // Refuse predictable or missing production session signing keys.

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// The visitor's address arrives in a header, added to by each proxy in front
// of the app. On Beanstalk there are two: the load balancer, then nginx on the
// server. Trusting only one made every visitor look like the load balancer,
// so they all shared one rate limit.
app.set('trust proxy', 2);
app.disable('x-powered-by');
// Why: First, so pages, photos and static files all get the security headers.
app.use(require('./services/securityHeaders'));

// In production static files are cached for a week: on costly mobile data a
// repeat visit should download almost nothing. In development nothing is
// cached, so a style change shows on the next refresh.
const staticMaxAge = process.env.NODE_ENV === 'production' ? '7d' : 0;
// Compress text responses (HTML, CSS, JS, JSON) here rather than in nginx.
// Beanstalk's own nginx config sets gzip in its server block, so our nginx
// file either did nothing or, placed in the server block, stopped nginx
// starting. Doing it in the app works the same on every host. Images are
// already compressed, so the library skips them.
app.use(require('compression')());
app.use('/img/photos', require('./routes/public/photos')); // Why: Check permission before the general static server can serve an image directly.
// The Android app download. Before the static server, so the phone saves it
// under a plain name. The file is added by hand; until then the link opens
// the web app, so it never breaks.
app.get('/field/app.apk', (req, res) => {
  const apk = path.join(__dirname, 'public', 'field', 'app.apk');
  if (!fs.existsSync(apk)) return res.redirect(302, '/field/');
  // Why no-cache: a phone must fetch the newest build of the app, not an old copy it kept.
  res.set('Cache-Control', 'no-cache');
  res.type('application/vnd.android.package-archive');
  res.set('Content-Disposition', 'attachment; filename="SRC-Field.apk"');
  res.sendFile(apk);
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: staticMaxAge }));
// Why 20kb: the forms read here are short text. A small limit stops an oversized post from tying up the server.
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(session({ // Keep session identity and role data out of client-controlled cookies.
  name: 'srca.sid', // Use a project-specific cookie name instead of the framework default.
  store: new PgSession({ conObject: knexConfig.connection, tableName: 'staff_sessions', createTableIfMissing: false }), // Use the migrated table so every app instance sees the same sessions.
  secret: sessionSecret, // Sign the opaque cookie identifier with a secret unavailable to browsers.
  resave: false, // Avoid rewriting unchanged sessions on each public page request.
  saveUninitialized: false, // Do not create cookies for visitors who have not signed in.
  cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 }, // Limit script access and keep staff sessions short-lived.
})); // Finish session middleware setup before any route reads or writes session data.
// Why: End staff sessions after 30 idle minutes or 8 hours (services/sessionTimeout.js), before the account is loaded.
app.use(require('./services/sessionTimeout').middleware);

app.use(async (req, res, next) => { // Load fresh role data so an admin's permission change takes effect on the next request.
  res.locals.user = null; // Keep public templates free of account data unless a valid staff session exists.
  if (!req.session.staffUserId) return next(); // Avoid a database lookup for anonymous visitors.
  try { // Pass database errors to Express instead of silently granting access.
    const staffUser = await db('staff_users').where({ staff_user_id: req.session.staffUserId, is_active: true }).first(); // Recheck account status and role for every authenticated request.
    if (!staffUser) { // Clear stale sessions when an account was disabled or removed.
      return req.session.destroy((error) => { // Remove invalid session state before continuing as anonymous.
        if (error) return next(error); // Preserve session-store failures for the app's error handler.
        res.clearCookie('srca.sid', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' }); // Remove the browser's stale session identifier.
        next(); // Continue as an anonymous visitor after clearing the stale cookie.
      }); // Finish removing the stale database session before continuing the request.
    } // End stale-account handling before attaching active identity data.
    req.staffUser = staffUser; // Keep the full row available only to server-side route middleware.
    res.locals.user = { staffUserId: staffUser.staff_user_id, fullName: staffUser.full_name, role: staffUser.role }; // Expose only fields templates need to render staff navigation.
    next(); // Continue after the role has been refreshed from PostgreSQL.
  } catch (error) { // Keep database failures in the normal error path.
    next(error); // Never treat a failed lookup as a successful login.
  } // End the per-request identity lookup before Express continues to site routes.
}); // Finish loading staff identity and role data for every dynamic page.

// One address for the site. The load balancer, the default Beanstalk URL and
// "www." all reach this app; Google should only ever see SITE_URL, or it
// splits the site's ranking across copies. Only active when CANONICAL_HOST
// is set (production), so localhost keeps working.
const CANONICAL_HOST = process.env.CANONICAL_HOST;
app.use((req, res, next) => {
  // The load balancer's health check must get a 200 from any host name.
  if (!CANONICAL_HOST || req.path === '/health' || req.hostname === CANONICAL_HOST) return next();
  res.redirect(301, `https://${CANONICAL_HOST}${req.originalUrl}`);
});

// The load balancer's health check: a plain "ok" with no template and no database query.
app.get('/health', (req, res) => res.type('text/plain').send('ok'));

// Added to CSS and JS links (?v=...). Browsers cache those files for a week,
// so each deploy needs a new address or visitors keep the old styles. The
// server's start time changes on every deploy.
const ASSET_VERSION = Date.now().toString(36);

// Values every template needs.
app.use((req, res, next) => {
  res.locals.assetVersion = ASSET_VERSION;
  res.locals.org = org;
  res.locals.seo = seo;
  res.locals.photos = photos;
  res.locals.pillarPhotos = forPillar;
  res.locals.businessPhotos = forBusiness;
  res.locals.programs = programs;
  res.locals.googleVerification = process.env.GOOGLE_SITE_VERIFICATION;
  res.locals.bingVerification = process.env.BING_SITE_VERIFICATION;
  res.locals.siteUrl = SITE_URL;
  res.locals.currentPath = req.path;
  res.locals.adminPage = req.path === '/login' || req.path.startsWith('/account-setup/') || req.path === '/admin' || req.path.startsWith('/admin/'); // Let the shared layout use a plain shell on private staff routes.
  res.locals.canonical = SITE_URL + (req.path === '/' ? '/' : req.path.replace(/\/$/, ''));
  // Why UTC: a stored date shows as the same day whatever time zone the server runs in.
  res.locals.formatDate = (d) =>
    new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  res.locals.formatNumber = (n) => Number(n || 0).toLocaleString('en-US');
  res.locals.titleCase = require('./services/titleCase'); // headings are title case (see services/titleCase.js)
  next();
});

// Why: Check decoy URLs first, so a hit is recorded before any page handler
// runs. Every request, decoy or not, then continues to the normal routes.
app.use(require('./routes/public/decoys'));
// Why: Refuse staff form posts that did not come from our own pages (see
// services/csrf.js). Placed after the template values so its refusal page renders.
app.use(require('./services/csrf'));
// Menu links made in the page builder (pages ticked for the header or footer,
// and the Blog link once a post is published). Staff and field pages have
// their own layouts and skip the lookup.
app.use(async (req, res, next) => {
  const own = req.path === '/login' || req.path.startsWith('/account-setup/') || req.path.startsWith('/admin') || req.path.startsWith('/field') || req.path === '/health';
  res.locals.siteMenu = own ? require('./services/cms/menu').EMPTY : await require('./services/cms/menu').get();
  next();
});

app.use('/', require('./routes/public/canaryHook')); // Why: Canarytokens reports a use of the canary AWS key here (Security page).
app.use('/', require('./routes/field')); // Offline field app at /field/ and its API.
app.use('/', require('./routes/admin')); // Register staff routes before public fallbacks so login and admin paths resolve.
app.use('/', require('./routes/public'));
app.use('/', require('./routes/public/cms')); // Why: Editor-made pages come after every built-in page, so a built-in address always wins.

// Nothing above matched the address. noindex keeps search engines from listing the error page.
app.use((req, res) => {
  res.status(404).render('public/message', {
    title: 'Page not found',
    description: 'This page does not exist.',
    noindex: true,
    heading: 'Page not found',
    body: 'The page may have moved. Start again from the home page.',
  });
});

// Last-resort handler: log the real error for staff, show visitors a plain
// message with no technical detail.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('public/message', {
    title: 'Something went wrong',
    description: 'The page could not be loaded.',
    noindex: true,
    heading: 'Something went wrong',
    body: 'The page could not be loaded. Please try again in a few minutes.',
  });
});

const port = process.env.PORT || 3000;
// Beanstalk sets PORT; nginx on the same instance forwards the load balancer's
// traffic to it. Locally the site runs on http://localhost:3000.
const server = app.listen(port, () => console.log(`SR&C site running on port ${port}`));
// Why: Node cuts off any request still arriving after 5 minutes. A 100 MB
// video on slow mobile data can take longer, so allow 20 minutes. Headers must
// still arrive within Node's usual 60 seconds, which keeps slow-header attacks out.
server.requestTimeout = 20 * 60 * 1000;
// Why: Delete data past its retention period once a day (services/retention.js). Production only,
// so a developer's local sample data is never removed by surprise.
if (process.env.NODE_ENV === 'production') require('./services/retention').schedule();
// Why: Email admins a summary of decoy hits, at most once per 15 minutes (services/decoyAlerts.js). Production only.
if (process.env.NODE_ENV === 'production') require('./services/decoyAlerts').schedule();
