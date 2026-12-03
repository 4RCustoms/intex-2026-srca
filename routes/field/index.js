// The offline field app: an installable web app at /field/ for staff in the
// Solomon Islands. The page itself holds no data and works with no signal;
// reports are saved on the phone and sent to the API below when there is
// signal. Every new report waits in the admin Review Queue.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const db = require('../../db/knex');
const { ENTRY_TYPES, UUID, checkEntry, checkPhotoConsent, cleanJpeg, reencodeJpeg } = require('../../services/fieldEntries');
const rateLimit = require('express-rate-limit');
const fieldSessions = require('../../services/fieldSessions');

const router = express.Router();
const MAX_PHOTOS_PER_ENTRY = 10;
// The two-record app (Project Visit, People Served): docs/FIELD_APP_V2.md.
const records = require('../../services/fieldPeople');

// The service worker keeps the app's files on the phone. Its cache is named
// after a hash of those files, so it only re-downloads them when one of them
// actually changed, and every server behind the load balancer agrees.
// Every file in public/field counts, so a new phone file needs no edit here.
// The Android download (*.apk) is left out: it is large and not part of the page.
const root = path.join(__dirname, '..', '..');
const SHELL_FILES = [
  ...fs.readdirSync(path.join(root, 'public/field'), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !f.name.endsWith('.apk'))
    .map((f) => path.relative(root, path.join(f.parentPath || f.path, f.name)))
    .sort(),
  'views/field/app.ejs', 'views/field/login.ejs', 'views/field/sw.js',
];
const FIELD_VERSION = crypto.createHash('sha1').update(SHELL_FILES.map((f) => fs.readFileSync(path.join(root, f))).join('')).digest('hex').slice(0, 10);
const SW_SOURCE = fs.readFileSync(path.join(root, 'views/field/sw.js'), 'utf8').replaceAll('__VERSION__', FIELD_VERSION);

// API calls answer in JSON. A signed-out phone gets 401, keeps its reports
// and shows a "Sign in to send" link instead of being redirected.
// API calls need the field app's own sign-in (services/fieldSessions.js);
// the admin session is not accepted here, and a field sign-in never opens
// admin. A signed-out phone gets 401, keeps its reports and shows "Sign in".
async function requireStaff(req, res, next) {
  try {
    req.staffUser = await fieldSessions.lookup(req);
    if (!req.staffUser) return res.status(401).json({ error: 'Sign in to send reports.' });
    res.set('Cache-Control', 'no-store');
    next();
  } catch (error) {
    next(error);
  }
}

// Express treats /field and /field/ as the same route, so check the real
// address: the service worker's scope is /field/ and needs the slash.
router.get('/field', (req, res) => {
  if (!req.originalUrl.startsWith('/field/')) return res.redirect(301, '/field/');
  res.set('Cache-Control', 'no-cache');
  res.render('field/app', { fieldVersion: FIELD_VERSION, entryTypes: ENTRY_TYPES });
});

// The service worker, served from /field/ so it controls only the field app, never the
// public site. no-cache: the phone checks for a new version each time it opens the app.
router.get('/field/sw.js', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.type('application/javascript').send(SW_SOURCE);
});

// The field app's own sign-in page. Same staff accounts and the same checks
// as /login, but it starts a field-only session (services/fieldSessions.js).
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });
const renderLogin = (res, status, error, email = '') => {
  res.set('Cache-Control', 'no-store');
  res.status(status).render('field/login', { fieldVersion: FIELD_VERSION, error, email, hours: fieldSessions.FIELD_HOURS });
};

// The field sign-in page. Already signed in? Go straight to the app.
router.get('/field/login', async (req, res, next) => {
  try {
    if (await fieldSessions.lookup(req)) return res.redirect('/field/');
    renderLogin(res, 200, null);
  } catch (error) {
    next(error);
  }
});

// Checks email, password and authenticator code (fieldSessions.authenticate), then starts
// a field session: a cookie sent only to /field, valid 72 hours. Guarded by loginLimit
// (10 tries per 15 minutes per address); unlike /login it does not use the account
// lockout (services/loginLockout.js). Flagged to the team on 2 Dec 2026.
router.post('/field/login', loginLimit, async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof req.body.password === 'string' ? req.body.password.slice(0, 1024) : '';
    const code = typeof req.body.totp_code === 'string' ? req.body.totp_code.trim() : '';
    const staffUser = await fieldSessions.authenticate(email, password, code);
    if (!staffUser) return renderLogin(res, 401, 'Those sign-in details were not accepted.', email);
    const { token } = await fieldSessions.create(staffUser.staff_user_id);
    res.cookie(fieldSessions.COOKIE, token, fieldSessions.cookieOptions());
    res.redirect(303, '/field/');
  } catch (error) {
    next(error);
  }
});

// Ends this phone's field sign-in. Saved reports stay on the phone.
router.post('/field/api/logout', async (req, res, next) => {
  try {
    await fieldSessions.revoke(req);
    const { maxAge, ...options } = fieldSessions.cookieOptions();
    res.clearCookie(fieldSessions.COOKIE, options);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

// The web app manifest: the name, icons and colours Android uses when the app is installed.
router.get('/field/manifest.webmanifest', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.type('application/manifest+json').send(JSON.stringify({
    id: '/field/',
    name: 'SR&C Field Reports',
    short_name: 'SR&C Field',
    description: 'Record project visits, results, stories and photos with or without signal.',
    start_url: '/field/',
    scope: '/field/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FBF3E3',
    theme_color: '#123C46',
    icons: [
      { src: '/img/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/img/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/img/brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }));
});

// Proves to Android that the Play Store app and this site belong together,
// so the app opens without a browser address bar. Only answers once the
// signing certificate is known (see docs/FIELD_APP.md).
router.get('/.well-known/assetlinks.json', (req, res, next) => {
  const fingerprint = process.env.ANDROID_CERT_SHA256;
  if (!fingerprint) return next();
  res.json([{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: process.env.ANDROID_PACKAGE || 'org.solomonrise.field', sha256_cert_fingerprints: fingerprint.split(',').map((f) => f.trim()) },
  }]);
});

// The project list. It needs a sign-in now, because the phone loads it beside
// the list of names. The phone keeps a copy for when there is no signal.
router.get('/field/api/projects', requireStaff, async (req, res, next) => {
  try {
    const projects = await db('projects as p')
      .join('pillars as pl', 'pl.pillar_id', 'p.pillar_id')
      .select('p.project_id', 'p.name', 'p.kind', 'p.province', 'pl.name as pillar', 'pl.slug as pillar_slug')
      .orderBy([{ column: 'pl.pillar_id' }, { column: 'p.name' }]);
    res.set('Cache-Control', 'no-store');
    // is_business: the phone offers monthly numbers only on a business.
    res.json(projects.map((p) => ({ ...p, is_business: p.kind === 'business' })));
  } catch (error) {
    next(error);
  }
});

// Lets the app check whether its field session is still valid (200 or 401).
router.get('/field/api/me', requireStaff, (req, res) => {
  res.json({ name: req.staffUser.full_name, expires_at: req.staffUser.field_expires_at });
});

// One report. The phone made entry_id when staff pressed Save, so sending the
// same report twice (a dropped connection, a retry) changes nothing.
// 256kb: 200 new people with full-length names come to about 90 KB.
router.post('/field/api/entries', requireStaff, express.json({ limit: '256kb' }), async (req, res, next) => {
  try {
    if (!req.is('application/json')) return res.status(415).json({ errors: ['Send the report as JSON.'] });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const staffId = req.staffUser.staff_user_id;
    if (!UUID.test(body.entry_id || '')) return res.status(400).json({ errors: ['The report has no valid ID. Delete it and record it again.'] });

    // A Project Visit or People Served record from the new app.
    if (body.record_type !== undefined && body.record_type !== null) {
      const answer = await records.saveRecord(body, staffId);
      return res.status(answer.status).json(answer.json);
    }

    // No record_type: a report saved by the old app. Same checks as before.
    const projects = await db('projects').pluck('project_id');
    const { row, consent, errors } = checkEntry(body, new Set(projects));
    if (errors.length) return res.status(400).json({ errors });

    const saved = await db.transaction(async (trx) => {
      const inserted = await trx('field_entries')
        .insert({ ...row, recorded_by: staffId, sent_by: staffId, review_status: 'pending' })
        .onConflict('entry_id').ignore()
        .returning('entry_id');
      if (!inserted.length) return false;
      if (consent) {
        await trx('media_consent_events').insert({ target_type: 'story', target_key: row.entry_id, event_type: 'consent', ...consent, changed_by: staffId });
      }
      // Saved with the report, so the Audit Log always shows whose sign-in sent it.
      await trx('staff_audit_events').insert({ staff_user_id: staffId, action: 'field_entry_uploaded', target_type: 'field_entry', target_key: row.entry_id, details: { record_type: null, entry_type: row.entry_type, project_id: row.project_id, recorded_by: staffId } });
      return true;
    });
    res.status(saved ? 201 : 200).json({ entry_id: row.entry_id, duplicate: !saved });
  } catch (error) {
    next(error);
  }
});

// One photo, sent as the JPEG body after its report is saved. Photos go one
// at a time so a dropped connection only repeats the photo it was sending.
router.put('/field/api/photos/:photoId', requireStaff, express.raw({ type: 'image/jpeg', limit: '4mb' }), async (req, res, next) => {
  try {
    const { photoId } = req.params;
    const entryId = String(req.query.entry_id || '');
    if (!UUID.test(photoId) || !UUID.test(entryId)) return res.status(400).json({ errors: ['This photo has no valid ID.'] });
    // A receipt is a photo of a paper receipt. No kind means an ordinary photo (old app).
    const kind = req.query.kind === undefined || req.query.kind === '' ? 'photo' : req.query.kind;
    if (kind !== 'photo' && kind !== 'receipt') return res.status(400).json({ errors: ['This photo could not be sent. Take it again.'] });
    const outline = cleanJpeg(req.body);
    // Why: Re-encode on the server too, so only a freshly written JPEG is stored.
    const jpeg = outline && (await reencodeJpeg(outline));
    if (!jpeg) return res.status(400).json({ errors: ['This photo could not be read. Take it again.'] });

    const entry = await db('field_entries').where({ entry_id: entryId.toLowerCase() }).first('entry_id', 'entry_date');
    // The phone sends the report again, then this photo.
    if (!entry) return res.status(404).json({ errors: ['Send the report first.'] });

    // A stuck retry loop on a phone must not fill the database.
    const already = Number((await db('field_photos').where({ entry_id: entry.entry_id }).count('* as n').first()).n);
    if (already >= MAX_PHOTOS_PER_ENTRY && !(await db('field_photos').where({ photo_id: photoId.toLowerCase() }).first('photo_id'))) return res.status(400).json({ errors: [`A report can have up to ${MAX_PHOTOS_PER_ENTRY} photos.`] });

    const entryDate = new Date(entry.entry_date).toISOString().slice(0, 10);
    // A receipt never shows people and is never offered for a public page,
    // so it carries no consent.
    const { showsPeople, event } = kind === 'receipt' ? { showsPeople: false, event: null } : checkPhotoConsent(req.query, entryDate);
    const saved = await db.transaction(async (trx) => {
      const inserted = await trx('field_photos')
        .insert({ photo_id: photoId.toLowerCase(), entry_id: entry.entry_id, kind, bytes: jpeg.bytes, width: jpeg.width, height: jpeg.height, size_bytes: jpeg.bytes.length, shows_people: showsPeople, uploaded_by: req.staffUser.staff_user_id })
        .onConflict('photo_id').ignore()
        .returning('photo_id');
      if (!inserted.length) return false;
      if (event) {
        await trx('media_consent_events').insert({ target_type: 'photo', target_key: `field:${photoId.toLowerCase()}`, event_type: 'consent', ...event, changed_by: req.staffUser.staff_user_id });
      }
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'field_entry_photo_uploaded', target_type: 'field_entry', target_key: entry.entry_id, details: { photo_id: photoId.toLowerCase(), kind } });
      return true;
    });
    res.status(saved ? 201 : 200).json({ photo_id: photoId, duplicate: !saved });
  } catch (error) {
    next(error);
  }
});

// The saved list of people served, for the name picker. Names are private:
// only a signed-in field account gets them, and nothing is cached on the way.
router.get('/field/api/people', requireStaff, async (req, res, next) => {
  try {
    res.json(await records.listPeople());
  } catch (error) {
    next(error);
  }
});

// Paid workers, for the wages rows.
router.get('/field/api/workers', requireStaff, async (req, res, next) => {
  try {
    res.json(await records.listWorkers());
  } catch (error) {
    next(error);
  }
});

// A JSON body over the size limit or with broken JSON gets a JSON answer the
// phone can show, not the HTML error page.
router.use('/field/api', (err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ errors: ['This is too large to send. Use a smaller photo.'] });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ errors: ['The report could not be read.'] });
  // A body that is not text at all (wrong encoding or charset).
  if (err.status === 415) return res.status(415).json({ errors: ['Send the report as JSON.'] });
  next(err);
});

module.exports = router;
