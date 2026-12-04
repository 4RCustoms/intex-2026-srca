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
const { router: authRouter, requireStaff } = require('./auth');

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

// Express treats /field and /field/ as the same route, so check the real
// address: the service worker's scope is /field/ and needs the slash.
router.get('/field', (req, res) => {
  if (!req.originalUrl.startsWith('/field/')) return res.redirect(301, '/field/');
  // No sign-in here: the page holds no data and has to open with no signal. The API routes below ask for the sign-in.
  // Why no-cache: the browser asks each time whether the page changed, so a new version is picked up.
  res.set('Cache-Control', 'no-cache');
  res.render('field/app', { fieldVersion: FIELD_VERSION, entryTypes: ENTRY_TYPES });
});

// The service worker, served from /field/ so it controls only the field app, never the
// public site. no-cache: the phone checks for a new version each time it opens the app.
router.get('/field/sw.js', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.type('application/javascript').send(SW_SOURCE);
});

// Sign-in, sign-out and "who am I" live in routes/field/auth.js.
// Why: The sign-in page loads the same versioned files, so it needs the version too.
router.use('/field', (req, res, next) => { res.locals.fieldVersion = FIELD_VERSION; next(); });
router.use(authRouter);

// The web app manifest: the name, icons and colours Android uses when the app is installed.
router.get('/field/manifest.webmanifest', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.type('application/manifest+json').send(JSON.stringify({
    id: '/field/',
    name: 'SR&C Field Reports',
    short_name: 'SR&C Field',
    description: 'Record project visits, results, stories and photos with or without signal.',
    // scope keeps the installed app inside /field/. standalone opens it full screen, with no browser bar.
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

// SHA-256 fingerprint of the certificate that signed public/field/app.apk. It is public, not a secret.
const APK_CERT_SHA256 = '28:F6:A0:7C:2D:E6:05:AC:82:E3:34:81:E0:A9:B9:54:DE:FF:BE:13:42:ED:D8:FA:D5:35:52:75:03:E2:94:C4';

// Proves to Android that the Play Store app and this site belong together,
// so the app opens without a browser address bar. Only answers once the
// signing certificate is known (see docs/FIELD_APP.md).
router.get('/.well-known/assetlinks.json', (req, res, next) => {
  // Why a default: the fingerprint is public (it is inside every copy of the
  // app), and without it the downloaded app shows a browser bar. It belongs
  // to the key that signed public/field/app.apk. Set ANDROID_CERT_SHA256 to
  // add the Play Store's key later (comma-separated).
  const fingerprint = process.env.ANDROID_CERT_SHA256 || APK_CERT_SHA256;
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
      .whereNull('p.finished_on') // A project marked finished in admin leaves the phone's list.
      .select('p.project_id', 'p.name', 'p.kind', 'p.province', 'pl.name as pillar', 'pl.slug as pillar_slug')
      .orderBy([{ column: 'pl.pillar_id' }, { column: 'p.name' }]);
    // Why no-store: the list is behind a sign-in, so nothing on the way keeps a copy.
    res.set('Cache-Control', 'no-store');
    // is_business: the phone offers monthly numbers only on a business.
    res.json(projects.map((p) => ({ ...p, is_business: p.kind === 'business' })));
  } catch (error) {
    next(error);
  }
});

// One report. The phone made entry_id when staff pressed Save, so sending the
// same report twice (a dropped connection, a retry) changes nothing.
// 256kb: 200 new people with full-length names come to about 90 KB.
router.post('/field/api/entries', requireStaff, express.json({ limit: '256kb' }), async (req, res, next) => {
  try {
    if (!req.is('application/json')) return res.status(415).json({ errors: ['Send the report as JSON.'] });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    // Why: Who sent a report comes from the sign-in, never from what the phone wrote in the body.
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

    // Why one transaction: the report, its consent record and its audit row are saved together or not at all.
    const saved = await db.transaction(async (trx) => {
      // Why pending: nothing sent from a phone counts in the public numbers until the office approves it.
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

// A correction to a report the office already has: the items staff chose to
// keep from the phone's copy on the "Two versions" screen. It waits in the
// Review Queue; it never changes the report by itself. The phone made
// correction_id, so sending it twice adds one row.
router.post('/field/api/entries/:entryId/corrections', requireStaff, express.json({ limit: '32kb' }), async (req, res, next) => {
  try {
    if (!req.is('application/json')) return res.status(415).json({ errors: ['Send the report as JSON.'] });
    if (!UUID.test(req.params.entryId)) return res.status(400).json({ errors: ['The report has no valid ID. Delete it and record it again.'] });
    const answer = await records.saveCorrection(req.params.entryId.toLowerCase(), req.body, req.staffUser.staff_user_id);
    res.status(answer.status).json(answer.json);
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

    const entry = await db('field_entries').where({ entry_id: entryId.toLowerCase() }).first('entry_id', 'entry_date', 'sent_by', 'recorded_by', 'review_status');
    // The phone sends the report again, then this photo.
    if (!entry) return res.status(404).json({ errors: ['Send the report first.'] });

    // A photo the server already has: answer as before, so a retry after the
    // review does not turn a sent photo into a failed one on the phone.
    const have = await db('field_photos').where({ photo_id: photoId.toLowerCase() }).first('photo_id');
    if (have) return res.status(200).json({ photo_id: photoId, duplicate: true });
    // Why: a receipt is proof of spending. Nobody else may add one to a
    // report, and nothing is added after the office has reviewed it, so what
    // was approved is what the record shows. 400, not 404: the phone stops
    // retrying on 400.
    const me = req.staffUser.staff_user_id;
    if (entry.sent_by !== me && entry.recorded_by !== me) return res.status(400).json({ errors: ['This photo belongs to another person\'s report. It was not added.'] });
    if (entry.review_status !== 'pending') return res.status(400).json({ errors: ['This report was already reviewed. The photo was not added.'] });

    // A stuck retry loop on a phone must not fill the database.
    const already = Number((await db('field_photos').where({ entry_id: entry.entry_id }).count('* as n').first()).n);
    if (already >= MAX_PHOTOS_PER_ENTRY) return res.status(400).json({ errors: [`A report can have up to ${MAX_PHOTOS_PER_ENTRY} photos.`] });

    const entryDate = new Date(entry.entry_date).toISOString().slice(0, 10);
    // A receipt never shows people and is never offered for a public page,
    // so it carries no consent.
    const { showsPeople, event } = kind === 'receipt' ? { showsPeople: false, event: null } : checkPhotoConsent(req.query, entryDate);
    // As with a report: the photo, its consent record and its audit row are saved together or not at all.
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

// IDs (no names) of people the office took off the list, so a phone that
// added one of them drops the name too. A separate address on purpose: a
// phone still running the older app reads every row of /people as a person.
router.get('/field/api/people/removed', requireStaff, async (req, res, next) => {
  try {
    res.json(await records.listRemovedPeople());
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
