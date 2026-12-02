// Staff screens for pages and blog posts: lists, the editor, preview.
// Mounted at /admin by routes/admin/index.js. Viewers can look; editors and
// admins change, publish and delete.
const express = require('express');
const staffAuth = require('../../services/staffAuth');
const entries = require('../../services/cms/entries');
const audit = require('../../services/cms/audit');
const { BLOCK_TYPES } = require('../../services/cms/blocks');
const { TEMPLATES } = require('../../services/cms/templates');
const publicSite = require('../../services/cms/public');
const menu = require('../../services/cms/menu');

const router = express.Router();

// The two kinds of entry share every screen; only the words and addresses differ.
const KINDS = {
  pages: { type: 'page', one: 'page', Many: 'Pages', base: '/admin/pages', live: (slug) => `/${slug}` },
  posts: { type: 'post', one: 'post', Many: 'Blog posts', base: '/admin/posts', live: (slug) => `/blog/${slug}` },
};

const NOTICES = {
  created: 'Created. Add your content and press Save draft.',
  published: 'Published. Visitors can now see this.',
  unpublished: 'Unpublished. Visitors can no longer see it. Your draft is kept.',
  restored: 'Restored. The old version is now your draft. Press Publish when you are happy with it.',
  duplicated: 'Copied. This is a new draft.',
  deleted: 'Deleted.',
};

const asId = (value) => (/^\d{1,9}$/.test(value) ? Number(value) : 0);
const editorOnly = staffAuth.requireRole('editor');
const viewerOnly = staffAuth.requireRole('viewer');

// The same plain 404 page for any page or post that doesn't exist or was deleted.
function notFound(res) {
  return res.status(404).render('public/message', { title: 'Not found', description: 'That page or post does not exist.', noindex: true, heading: 'Not found', body: 'It may have been deleted. Go back to the list and choose another.' });
}

// Loads the entry for a route, or sends the visitor to the right list/404.
async function load(req, res, kind) {
  const entry = await entries.get(asId(req.params.id));
  if (!entry || entry.type !== kind.type) {
    notFound(res);
    return null;
  }
  return entry;
}

// Turns a body (JSON from the editor, or a plain form) into save fields.
// The editor sends blocks as a JSON array; a plain form sends them as text in `blocks_json`.
function fieldsFrom(body) {
  const b = body || {};
  return { ...b, blocks: b.blocks !== undefined ? b.blocks : b.blocks_json };
}

for (const [path, kind] of Object.entries(KINDS)) {
  // The list of pages or posts (/admin/pages, /admin/posts).
  router.get(`/${path}`, viewerOnly, async (req, res, next) => {
    try {
      const rows = await entries.list(kind.type);
      res.render('admin/cms/list', { title: `${kind.Many} | SR&C staff`, description: `Add and edit ${kind.Many.toLowerCase()}.`, noindex: true, kind, rows, canEdit: req.staffUser.role !== 'viewer', notice: NOTICES[req.query.notice] || null });
    } catch (err) { next(err); }
  });

  // Add: choose a template (pages) and a title.
  router.get(`/${path}/new`, editorOnly, (req, res) => {
    res.render('admin/cms/new', { title: `Add ${kind.one} | SR&C staff`, description: `Start a new ${kind.one}.`, noindex: true, kind, templates: kind.type === 'page' ? TEMPLATES : null, errors: [], values: { title: '', template: 'blank' } });
  });

  // Creates a draft from the title (and template) and opens it in the page builder.
  router.post(`/${path}/new`, editorOnly, async (req, res, next) => {
    try {
      const values = { title: String(req.body.title || ''), template: TEMPLATES[req.body.template] ? req.body.template : 'blank' };
      const result = await entries.create({ type: kind.type, title: values.title, template: values.template, staffId: req.staffUser.staff_user_id });
      if (result.errors) return res.status(422).render('admin/cms/new', { title: `Add ${kind.one} | SR&C staff`, description: `Start a new ${kind.one}.`, noindex: true, kind, templates: kind.type === 'page' ? TEMPLATES : null, errors: result.errors, values });
      res.redirect(`${kind.base}/${result.entry.entry_id}?notice=created`);
    } catch (err) { next(err); }
  });

  // The page builder: elements on the left, the real page in the middle.
  router.get(`/${path}/:id`, viewerOnly, async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      const [revisions, categories] = await Promise.all([entries.revisions(entry.entry_id), kind.type === 'post' ? entries.categories() : []]);
      res.set('Cache-Control', 'no-store');
      res.render('admin/cms/builder', {
        kind, entry, revisions, categories, blockTypes: BLOCK_TYPES, readOnly: req.staffUser.role === 'viewer',
        notice: NOTICES[req.query.notice] || null,
      });
    } catch (err) { next(err); }
  });

  // The page as the builder shows it. GET draws the saved draft; POST draws
  // what is in the builder right now (not saved yet), so the picture always
  // matches what staff are editing. Nothing is stored by either.
  const canvas = async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      const body = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};
      const draft = { ...entry };
      if (Array.isArray(body.blocks)) draft.draft_blocks = body.blocks;
      if (typeof body.title === 'string' && body.title.trim()) draft.title = body.title.trim().slice(0, 160);
      if (body.featured_media_id !== undefined) draft.featured_media_id = asId(String(body.featured_media_id)) || null;
      // This one response may be shown in a frame, by our own pages only.
      // Every other page keeps the site-wide rule that nothing may frame it.
      res.set('X-Frame-Options', 'SAMEORIGIN');
      const csp = res.get('Content-Security-Policy');
      if (csp) res.set('Content-Security-Policy', csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
      res.set('Cache-Control', 'no-store');
      await publicSite.renderEntry(req, res, draft, { preview: true, canvas: true });
    } catch (err) { next(err); }
  };
  // The page builder's live picture. GET draws the saved draft; POST draws the blocks the
  // builder sends (up to 2 MB of JSON) without saving them.
  router.get(`/${path}/:id/canvas`, viewerOnly, canvas);
  router.post(`/${path}/:id/canvas`, viewerOnly, express.json({ limit: '2mb' }), canvas);

  // The earlier form-style editor, kept as a fallback.
  router.get(`/${path}/:id/classic`, viewerOnly, async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      const [revisions, categories] = await Promise.all([entries.revisions(entry.entry_id), kind.type === 'post' ? entries.categories() : []]);
      res.set('Cache-Control', 'no-store');
      res.render('admin/cms/editor', {
        title: `${entry.title} | SR&C staff`, description: `Edit ${kind.one}.`, noindex: true,
        kind, entry, revisions, categories, blockTypes: BLOCK_TYPES, readOnly: req.staffUser.role === 'viewer',
        notice: NOTICES[req.query.notice] || null,
      });
    } catch (err) { next(err); }
  });

  // Save draft or Publish. The editor posts JSON (a long page is too big for
  // the site-wide 20 KB form limit); a plain form post works too.
  router.post(`/${path}/:id/save`, editorOnly, express.json({ limit: '2mb' }), async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      const wantsJson = req.is('json');
      const staffId = req.staffUser.staff_user_id;
      const fields = fieldsFrom(req.body);
      const publishing = (req.body || {}).action === 'publish';
      let result = await entries.saveDraft(entry.entry_id, fields, staffId);
      if (!result.errors && publishing) result = await entries.publish(entry.entry_id, staffId);
      if (result.errors) {
        if (wantsJson) return res.status(422).json({ ok: false, errors: result.errors });
        return res.status(422).render('public/message', { title: 'Not saved', description: 'Fix the problems and try again.', noindex: true, heading: 'Not saved', body: result.errors.map((e) => e.message).join(' ') });
      }
      if (publishing) {
        menu.clear(); // header and footer links may have changed
        await audit(req, 'cms_published', kind.type, entry.entry_id);
        const to = `${kind.base}/${entry.entry_id}?notice=published`;
        return wantsJson ? res.json({ ok: true, redirect: to }) : res.redirect(to);
      }
      const saved = result.entry;
      if (wantsJson) return res.json({ ok: true, notice: 'Saved', entry: { slug: saved.slug, status: saved.status, unpublished_changes: saved.unpublished_changes, updated_at: saved.updated_at } });
      res.redirect(`${kind.base}/${entry.entry_id}`);
    } catch (err) { next(err); }
  });

  // Takes the entry off the public site; the draft and versions stay. Logged as cms_unpublished.
  router.post(`/${path}/:id/unpublish`, editorOnly, async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      await entries.unpublish(entry.entry_id);
      menu.clear();
      await audit(req, 'cms_unpublished', kind.type, entry.entry_id);
      res.redirect(`${kind.base}/${entry.entry_id}?notice=unpublished`);
    } catch (err) { next(err); }
  });

  // Makes a private draft copy with its own address, to start a similar page.
  router.post(`/${path}/:id/duplicate`, editorOnly, async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      const copy = await entries.duplicate(entry.entry_id, req.staffUser.staff_user_id);
      res.redirect(`${kind.base}/${copy.entry.entry_id}?notice=duplicated`);
    } catch (err) { next(err); }
  });

  // Copies an old published version back into the draft (it is not live until published).
  router.post(`/${path}/:id/restore/:revisionId`, editorOnly, async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      const result = await entries.restore(entry.entry_id, asId(req.params.revisionId), req.staffUser.staff_user_id);
      if (result.notFound) return notFound(res);
      await audit(req, 'cms_restored', kind.type, entry.entry_id, { version: result.version });
      res.redirect(`${kind.base}/${entry.entry_id}?notice=restored`);
    } catch (err) { next(err); }
  });

  // Deleting asks first, on its own page, so it works without scripts and cannot be done by a stray click.
  router.get(`/${path}/:id/delete`, editorOnly, async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      res.render('admin/cms/delete', { title: `Delete ${entry.title} | SR&C staff`, description: `Confirm deleting this ${kind.one}.`, noindex: true, kind, entry });
    } catch (err) { next(err); }
  });

  // Deletes after the confirmation page (GET .../delete). Logged as cms_deleted.
  router.post(`/${path}/:id/delete`, editorOnly, async (req, res, next) => {
    try {
      const entry = await load(req, res, kind);
      if (!entry) return;
      await entries.remove(entry.entry_id);
      menu.clear();
      await audit(req, 'cms_deleted', kind.type, entry.entry_id);
      res.redirect(`${kind.base}?notice=deleted`);
    } catch (err) { next(err); }
  });
}

// Preview shows the draft the way visitors will see it. The public renderer
// belongs to another part of the build; until it exists, show the blocks as text.
router.get('/preview/:id', viewerOnly, async (req, res, next) => {
  try {
    const entry = await entries.get(asId(req.params.id));
    if (!entry) return notFound(res);
    let publicSite = null;
    try {
      publicSite = require('../../services/cms/public');
    } catch (err) {
      if (err.code !== 'MODULE_NOT_FOUND' || !String(err.message).includes('cms/public')) throw err;
    }
    res.set('Cache-Control', 'no-store');
    if (publicSite && typeof publicSite.renderEntry === 'function') return await publicSite.renderEntry(req, res, entry, { preview: true });
    res.render('admin/cms/preview-json', { title: `Preview: ${entry.title} | SR&C staff`, description: 'Draft preview.', noindex: true, entry });
  } catch (err) { next(err); }
});

module.exports = router;
