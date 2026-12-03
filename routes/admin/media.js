// The media library: one Finder-style list of every photo and video, with one
// switch for each ("Shown on the website"), a details panel with the consent
// record, search and filters. Mounted at /admin/media. Viewers can look;
// editors and admins can change things. Consent is recorded and withdrawn by
// admins only, through the forms that post to /admin/consent (routes/admin/consent.js).
const express = require('express');
const multer = require('multer');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const media = require('../../services/cms/media');
const library = require('../../services/cms/library');
const { photos } = require('../../services/photos');
const audit = require('../../services/cms/audit');
const csrf = require('../../services/csrf');

const router = express.Router();
const canEdit = staffAuth.requireRole('editor');
const MAX_ALT = 200;

// Why: A video can be 100 MB, too much to hold in the small server's memory,
// so uploads go to a temporary file first and are removed once handled.
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: media.MAX_VIDEO_BYTES, files: 1, fields: 5 } });

const NOTICES = {
  uploaded: 'Added to the library.',
  saved: 'Changes saved.',
  deleted: 'Deleted.',
  on: 'Shown on the website.',
  off: 'Hidden from the website.',
  consent: 'Consent recorded. Shown on the website.',
  withdrawn: 'Consent withdrawn. Hidden from the website.',
};
// Shown as an error when the consent form comes back unfinished.
const PROBLEMS = {
  consentInvalid: 'Consent was not saved. Fill in who gave consent, the date and whether children are shown. If children are shown, add the guardian\'s name and date.',
};

const TYPE_WORD = { page: 'page', post: 'blog post' };

// Where to go back to after a change: the same search, filters and open item.
const backTo = (req, notice, openId) => library.address(req.body?.back, notice, openId);

// One place draws the library page, so an error shows above the same list with the staff member's answers kept.
async function renderLibrary(req, res, { status = 200, error = null, notice = null, values = {}, openId = null } = {}) {
  const filters = library.readQuery(req.query);
  const isAdmin = req.staffUser.role === 'admin';
  // Why: Consent records name guardians, so only admins get them (as on the old Consent page).
  const { all, shown } = await library.list(filters, { withRecords: isAdmin });
  const queryString = new URLSearchParams(Object.entries(filters).filter(([k, v]) => v && !(k === 'sort' && v === 'date'))).toString();
  // Why: The page can show consent records, so no browser or proxy may keep a copy.
  res.set('Cache-Control', 'no-store');
  res.status(status).render('admin/media/index', {
    title: 'Media | SR&C staff',
    description: 'Photos and videos for pages and blog posts.',
    noindex: true,
    items: shown,
    total: all.length,
    filters,
    filterOptions: library.FILTERS,
    sorts: library.SORTS,
    queryString,
    openId: openId || (typeof req.query.info === 'string' ? req.query.info : null),
    canEdit: ['editor', 'admin'].includes(req.staffUser.role),
    isAdmin,
    maxMb: media.MAX_BYTES / (1024 * 1024),
    maxVideoMb: media.MAX_VIDEO_BYTES / (1024 * 1024),
    notice,
    error,
    values,
  });
}

// What staff typed about an item, checked on the server.
function readDetails(body = {}) { // Express 5 leaves req.body undefined when no form was sent.
  const altText = typeof body.alt_text === 'string' ? body.alt_text.trim() : '';
  const showsPeople = body.shows_people === 'yes';
  if (!altText) return { error: 'Describe it for people who can\'t see it.' };
  if (altText.length > MAX_ALT) return { error: `Keep the description to ${MAX_ALT} characters or fewer.` };
  return { altText, showsPeople };
}

// The library page.
router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    await renderLibrary(req, res, { notice: NOTICES[req.query.notice] || null, error: PROBLEMS[req.query.notice] || null });
  } catch (error) { next(error); }
});

// The list the page builder's "Choose photo" window reads. Items that are
// switched off, or show people without consent, are listed as
// available:false: the builder still shows them where already used, but
// does not offer them for new use.
router.get('/picker.json', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const items = await media.listAll();
    res.set('Cache-Control', 'no-store');
    res.json(items.map((p) => {
      const consented = !p.shows_people || p.consentStatus === 'recorded';
      return {
        media_id: p.media_id,
        kind: p.kind,
        thumb: p.thumb,
        alt: p.alt_text,
        shows_people: p.shows_people,
        consented,
        available: p.in_use && consented,
      };
    }));
  } catch (error) { next(error); }
});

// Is this upload a video? Checked from the file's first bytes, not its name.
// Why: A file name and the type a browser reports can be set to anything. An
// MP4 file has the letters "ftyp" at bytes 4 to 7.
async function looksLikeMp4(file) {
  const fh = await fs.open(file.path, 'r');
  try {
    const head = Buffer.alloc(12);
    await fh.read(head, 0, 12, 0);
    return head.toString('latin1', 4, 8) === 'ftyp';
  } finally {
    await fh.close();
  }
}

// Add a photo or video.
router.post('/upload', canEdit, (req, res, next) => {
  upload.single('photo')(req, res, async (uploadError) => {
    try {
      // The upload form is read by multer, so the token is checked here, not in the shared check.
      if (!csrf.verify(req)) return res.status(403).render('public/message', { title: 'Action not accepted', description: 'This action could not be checked.', noindex: true, heading: 'Action not accepted', body: 'This form was out of date or came from another site. Go back, reload the page and try again.' });
      const values = { alt_text: (req.body && req.body.alt_text) || '', shows_people: req.body && req.body.shows_people === 'yes', open: true };
      if (uploadError) {
        const tooBig = uploadError.code === 'LIMIT_FILE_SIZE';
        return renderLibrary(req, res, { status: tooBig ? 413 : 400, values, error: tooBig ? `That file is bigger than ${media.MAX_VIDEO_BYTES / (1024 * 1024)} MB. Make it smaller and try again.` : 'The upload did not work. Please try again.' });
      }
      if (!req.file) return renderLibrary(req, res, { status: 400, values, error: 'Choose a photo or video to upload first.' });
      const details = readDetails(req.body);
      if (details.error) return renderLibrary(req, res, { status: 400, values, error: details.error });
      try {
        let added;
        if (await looksLikeMp4(req.file)) {
          added = await media.addVideo({ file: { path: req.file.path, size: req.file.size }, originalName: req.file.originalname, altText: details.altText, showsPeople: details.showsPeople, staffId: req.staffUser.staff_user_id });
        } else {
          // Why: The upload limit above is the video size, so a photo is checked
          // against its own smaller limit here.
          if (req.file.size > media.MAX_BYTES) return renderLibrary(req, res, { status: 413, values, error: `That photo is bigger than ${media.MAX_BYTES / (1024 * 1024)} MB. Make it smaller and try again.` });
          added = await media.addPhoto({ buffer: await fs.readFile(req.file.path), originalName: req.file.originalname, altText: details.altText, showsPeople: details.showsPeople, staffId: req.staffUser.staff_user_id });
        }
        await audit(req, 'media_uploaded', 'media', added.media_id, { kind: added.kind, shows_people: details.showsPeople });
      } catch (error) {
        if (error instanceof media.UploadError) return renderLibrary(req, res, { status: 400, values, error: error.message });
        throw error;
      }
      res.redirect('/admin/media?notice=uploaded');
    } catch (error) {
      next(error);
    } finally {
      // Why: The temporary file is removed whether the upload worked or not, so
      // the server's disk does not fill up.
      if (req.file) fs.rm(req.file.path, { force: true }).catch(() => {});
    }
  });
});

// Show an item on the website, or hide it. Showing needs consent if it shows people.
async function switchItem(req, res, { table, where, targetType, key, openId }) {
  const on = req.body.use === 'on';
  // Why: The rule is read from the same list the page draws (canSwitchOn), so
  // the server and the screen cannot disagree.
  const items = (await library.list(library.readQuery({}))).all;
  const item = items.find((i) => i.id === openId);
  if (!item) return renderLibrary(req, res, { status: 404, error: 'That item no longer exists.' });
  if (on && !item.canSwitchOn) {
    const why = item.consentStatus === 'withdrawn' ? 'Consent for this was withdrawn, so it can\'t be shown.' : 'This shows people and has no consent recorded, so it can\'t be shown.';
    return renderLibrary(req, res, { status: 409, openId, error: `${why} ${req.staffUser.role === 'admin' ? 'Record consent first.' : 'Ask an admin to record consent first.'}` });
  }
  if (table === 'site_photos') {
    // Why: site_photos only has rows for the photos that existed when the table was
    // made. A newer photo has no row, so an update alone changes nothing. Insert the
    // row, or change the one that is there. A new row keeps "shows people" as the
    // list shows it for a photo with no row (services/cms/library.js).
    const by = req.staffUser.staff_user_id;
    await db('site_photos').insert({ photo_key: key, in_use: on, shows_people: item.shows_people, updated_by: by })
      .onConflict('photo_key').merge({ in_use: on, updated_by: by, updated_at: db.fn.now() });
  } else {
    await db(table).where(where).update({ in_use: on });
  }
  await audit(req, on ? 'media_switched_on' : 'media_switched_off', targetType, key);
  // Why: Switched from the details panel, staff come back to the panel, where a
  // hidden item that pages still use says so.
  res.redirect(backTo(req, on ? 'on' : 'off', req.body.panel === '1' ? openId : null));
}

// A photo or video id is a whole number; anything else is not one of our addresses.
router.param('id', (req, res, next, value) => (/^\d{1,9}$/.test(value) ? next() : next('router')));
// Only the photo keys in services/photos.js are accepted; anything else is a 404.
router.param('key', (req, res, next, value) => (Object.prototype.hasOwnProperty.call(photos, value) ? next() : next('router')));

// Switch an uploaded photo or video on or off (see switchItem above).
router.post('/:id/use', canEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await switchItem(req, res, { table: 'cms_media', where: { media_id: id }, targetType: 'media', key: id, openId: `m${id}` });
  } catch (error) { next(error); }
});

// Switch one of SR&C's own photos on or off. Its row lives in site_photos.
router.post('/site/:key/use', canEdit, async (req, res, next) => {
  try {
    const { key } = req.params;
    await switchItem(req, res, { table: 'site_photos', where: { photo_key: key }, targetType: 'site_photo', key, openId: `site-${key}` });
  } catch (error) { next(error); }
});

// Why: Saying something shows nobody switches off the consent check for it,
// so only an admin may do that to an item already marked as showing people.
function peopleRefused(req, wasPeople, nowPeople) {
  return wasPeople && !nowPeople && req.staffUser.role !== 'admin';
}
const PEOPLE_ADMIN_ONLY = 'Only an admin can mark something as not showing people. Ask an admin to check it.';

// Change an upload's description or whether it shows people.
router.post('/:id/edit', canEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const openId = `m${id}`;
    const details = readDetails(req.body);
    if (details.error) return renderLibrary(req, res, { status: 400, error: details.error, openId });
    const current = await db('cms_media').where({ media_id: id }).first('shows_people');
    if (!current) return renderLibrary(req, res, { status: 404, error: 'That item no longer exists.' });
    if (peopleRefused(req, current.shows_people, details.showsPeople)) return renderLibrary(req, res, { status: 403, openId, error: PEOPLE_ADMIN_ONLY });
    await db('cms_media').where({ media_id: id }).update({ alt_text: details.altText, shows_people: details.showsPeople });
    await audit(req, 'media_edited', 'media', id, { shows_people: details.showsPeople });
    res.redirect(backTo(req, 'saved', openId));
  } catch (error) { next(error); }
});

// Change whether one of SR&C's photos shows people (its description is fixed in code).
router.post('/site/:key/people', canEdit, async (req, res, next) => {
  try {
    const { key } = req.params;
    const openId = `site-${key}`;
    const showsPeople = req.body.shows_people === 'yes';
    const current = await db('site_photos').where({ photo_key: key }).first('shows_people');
    // Why: A photo with no row counts as showing people (library.SITE_DEFAULT), so the admin-only rule applies to it too.
    const wasPeople = current ? current.shows_people : library.SITE_DEFAULT.shows_people;
    if (peopleRefused(req, wasPeople, showsPeople)) return renderLibrary(req, res, { status: 403, openId, error: PEOPLE_ADMIN_ONLY });
    await db('site_photos').insert({ photo_key: key, shows_people: showsPeople, updated_by: req.staffUser.staff_user_id }).onConflict('photo_key').merge({ shows_people: showsPeople, updated_by: req.staffUser.staff_user_id, updated_at: db.fn.now() });
    await audit(req, 'media_edited', 'site_photo', key, { shows_people: showsPeople });
    res.redirect(backTo(req, 'saved', openId));
  } catch (error) { next(error); }
});

// One of SR&C's photos that is switched off, for staff to look at. The public
// address (routes/public/photos.js) no longer serves it. A photo whose consent
// was withdrawn is not shown here either, as before.
router.get('/site/:key/file/:width', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const { key } = req.params;
    const width = Number(req.params.width);
    if (!photos[key].widths.includes(width)) return next('router');
    // Why: Consent history is append-only, so the newest event is the current answer.
    const latest = await db('media_consent_events').where({ target_type: 'photo', target_key: key }).orderBy('media_consent_event_id', 'desc').first('event_type');
    if (latest && latest.event_type === 'withdrawal') return res.status(404).type('text/plain').send('Not found');
    // Why: This photo is hidden from the public, so no cache may keep a copy.
    res.set('Cache-Control', 'no-store');
    // Why: A browser that stops the download part-way is not a fault to report.
    res.sendFile(path.join(__dirname, '../../public/img/photos', `${key}-${width}.webp`), (error) => { if (error && !res.headersSent) next(error); });
  } catch (error) { next(error); }
});

// Delete an upload, unless a page or post still uses it.
router.post('/:id/delete', canEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const inUse = await media.remove(id);
    if (inUse.length) {
      const names = inUse.map((e) => `"${e.title}" (${TYPE_WORD[e.type] || e.type})`).join(', ');
      return renderLibrary(req, res, { status: 409, openId: `m${id}`, error: `This can't be deleted because it is used on: ${names}. Take it off ${inUse.length === 1 ? 'that page' : 'those pages'} first, or hide it from the website.` });
    }
    await audit(req, 'media_deleted', 'media', id);
    res.redirect(backTo(req, 'deleted'));
  } catch (error) { next(error); }
});

module.exports = router;
