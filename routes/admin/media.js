// The media library: see, upload, describe and delete photos. Mounted at
// /admin/media. Viewers can look; editors and admins can change things.
const express = require('express');
const multer = require('multer');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const media = require('../../services/cms/media');
const audit = require('../../services/cms/audit');
const csrf = require('../../services/csrf');

const router = express.Router();
const canEdit = staffAuth.requireRole('editor');
const MAX_ALT = 200;

// The file is held in memory (10 MB at most) so sharp can check it before anything is written to disk.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: media.MAX_BYTES, files: 1, fields: 5 } });

const NOTICES = {
  uploaded: 'Photo added to the library.',
  saved: 'Changes saved.',
  deleted: 'Photo deleted.',
};

const TYPE_WORD = { page: 'page', post: 'blog post' };

// One place draws the library page, so an error can show above the same grid with the staff member's answers kept.
async function renderLibrary(req, res, { status = 200, error = null, notice = null, values = {}, errorId = null } = {}) {
  res.set('Cache-Control', 'no-store');
  res.status(status).render('admin/media/index', {
    title: 'Media library | SRCA staff',
    description: 'Photos for pages and blog posts.',
    noindex: true,
    photos: await media.listAll(),
    canEdit: ['editor', 'admin'].includes(req.staffUser.role),
    maxMb: media.MAX_BYTES / (1024 * 1024),
    notice,
    error,
    errorId,
    values,
  });
}

// What staff typed about a photo, checked on the server.
function readDetails(body = {}) { // Express 5 leaves req.body undefined when no form was sent.
  const altText = typeof body.alt_text === 'string' ? body.alt_text.trim() : '';
  const showsPeople = body.shows_people === 'yes';
  if (!altText) return { error: 'Describe the photo for people who can\'t see it. This is required.' };
  if (altText.length > MAX_ALT) return { error: `Keep the description to ${MAX_ALT} characters or fewer.` };
  return { altText, showsPeople };
}

// The library page.
router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    await renderLibrary(req, res, { notice: NOTICES[req.query.notice] || null });
  } catch (error) { next(error); }
});

// The list the editor's "Choose photo" window reads. Photos that show people
// are listed with consented:false so the editor can warn before one is used.
router.get('/picker.json', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const photos = await media.listAll();
    res.set('Cache-Control', 'no-store');
    res.json(photos.map((p) => ({
      media_id: p.media_id,
      thumb: p.thumb,
      alt: p.alt_text,
      shows_people: p.shows_people,
      consented: !p.shows_people || p.consentStatus === 'recorded',
    })));
  } catch (error) { next(error); }
});

// Add a photo.
router.post('/upload', canEdit, (req, res, next) => {
  upload.single('photo')(req, res, async (uploadError) => {
    try {
      // The upload form is read by multer, so the token is checked here, not in the shared check.
      if (!csrf.verify(req)) return res.status(403).render('public/message', { title: 'Action not accepted', description: 'This action could not be checked.', noindex: true, heading: 'Action not accepted', body: 'This form was out of date or came from another site. Go back, reload the page and try again.' });
      const values = { alt_text: (req.body && req.body.alt_text) || '', shows_people: req.body && req.body.shows_people === 'yes' };
      if (uploadError) {
        const tooBig = uploadError.code === 'LIMIT_FILE_SIZE';
        return renderLibrary(req, res, { status: tooBig ? 413 : 400, values, error: tooBig ? `That photo is bigger than ${media.MAX_BYTES / (1024 * 1024)} MB. Make it smaller and try again.` : 'The upload did not work. Please try again.' });
      }
      if (!req.file) return renderLibrary(req, res, { status: 400, values, error: 'Choose a photo to upload first.' });
      const details = readDetails(req.body);
      if (details.error) return renderLibrary(req, res, { status: 400, values, error: details.error });
      try {
        const added = await media.addPhoto({ buffer: req.file.buffer, originalName: req.file.originalname, altText: details.altText, showsPeople: details.showsPeople, staffId: req.staffUser.staff_user_id });
        await audit(req, 'media_uploaded', 'media', added.media_id, { shows_people: details.showsPeople });
      } catch (error) {
        if (error instanceof media.UploadError) return renderLibrary(req, res, { status: 400, values, error: error.message });
        throw error;
      }
      res.redirect('/admin/media?notice=uploaded');
    } catch (error) { next(error); }
  });
});

// A photo id is a whole number; anything else is not one of our addresses.
router.param('id', (req, res, next, value) => (/^\d{1,9}$/.test(value) ? next() : next('router')));

// Change a photo's description or whether it shows people.
router.post('/:id/edit', canEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const details = readDetails(req.body);
    if (details.error) return renderLibrary(req, res, { status: 400, error: details.error, errorId: id });
    const current = await db('cms_media').where({ media_id: id }).first('shows_people');
    if (!current) return renderLibrary(req, res, { status: 404, error: 'That photo no longer exists.' });
    // Saying a photo shows nobody switches off the consent check for it, so
    // only an admin may do that to a photo already marked as showing people.
    if (current.shows_people && !details.showsPeople && req.staffUser.role !== 'admin') {
      return renderLibrary(req, res, { status: 403, errorId: id, error: 'Only an admin can mark a photo as not showing people. Ask an admin to check it.' });
    }
    await db('cms_media').where({ media_id: id }).update({ alt_text: details.altText, shows_people: details.showsPeople });
    await audit(req, 'media_edited', 'media', id, { shows_people: details.showsPeople });
    res.redirect('/admin/media?notice=saved');
  } catch (error) { next(error); }
});

// Delete a photo, unless a page or post still uses it.
router.post('/:id/delete', canEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const inUse = await media.remove(id);
    if (inUse.length) {
      const names = inUse.map((e) => `"${e.title}" (${TYPE_WORD[e.type] || e.type})`).join(', ');
      return renderLibrary(req, res, { status: 409, errorId: id, error: `This photo can't be deleted because it is used on: ${names}. Take it off ${inUse.length === 1 ? 'that page' : 'those pages'} first.` });
    }
    await audit(req, 'media_deleted', 'media', id);
    res.redirect('/admin/media?notice=deleted');
  } catch (error) { next(error); }
});

module.exports = router;
