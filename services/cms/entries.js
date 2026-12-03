// Pages and blog posts: saving drafts, publishing, version history.
// Every function that takes staff input checks it here, so the routes stay
// thin and a later caller (the AI helper) gets the same rules.
const db = require('../../db/knex');
const { validateBlocks } = require('./blocks');
const { blocksFor } = require('./templates');

// First path segments the site already uses. A page with one of these slugs
// would never be reached (or would hide the real page), so they are refused.
const RESERVED_PAGE_SLUGS = new Set([
  'admin', 'login', 'logout', 'about', 'our-work', 'businesses', 'impact-map', 'accountability',
  'get-involved', 'university-projects', 'contact', 'privacy', 'success-stories', 'stories', 'blog',
  'sitemap.xml', 'robots.txt', 'health', 'img', 'css', 'js', 'video', 'uploads',
  'give', 'stripe', // the Give page and Stripe's webhook (routes/public/give.js)
]);
// /blog/category/<slug> is a list page, so a post called "category" would be unreachable.
const RESERVED_POST_SLUGS = new Set(['category']);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// "Our Water Project!" -> "our-water-project". Accents are folded so that
// "Café" does not lose its letter.
function slugify(text) {
  return String(text || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');
}

// A plain-English reason a slug cannot be used, or null when it is fine.
async function slugProblem(type, slug, ignoreId = 0) {
  if (!slug) return 'Enter an address, using letters, numbers and hyphens.';
  if (!SLUG_PATTERN.test(slug)) return 'The address can only use lowercase letters, numbers and hyphens.';
  const reserved = type === 'page' ? RESERVED_PAGE_SLUGS : RESERVED_POST_SLUGS;
  if (reserved.has(slug)) return `"${slug}" is already used by the SR&C site. Choose a different address.`;
  const clash = await db('cms_entries').where({ type, slug }).whereNot({ entry_id: ignoreId }).first('entry_id');
  if (clash) return `Another ${type === 'page' ? 'page' : 'post'} already uses the address "${slug}". Choose a different one.`;
  // An address another entry is still showing publicly is taken too, even if its draft moved on.
  const live = await db('cms_entries').where({ type, status: 'published' }).whereNot({ entry_id: ignoreId }).whereRaw("published_meta->>'slug' = ?", [slug]).first('entry_id');
  if (live) return `Another ${type === 'page' ? 'page' : 'post'} is still live at the address "${slug}". Choose a different one.`;
  return null;
}

// A free slug close to the wanted one: "about" -> "about-page", "news" -> "news-2".
async function freeSlug(type, wanted) {
  const reserved = type === 'page' ? RESERVED_PAGE_SLUGS : RESERVED_POST_SLUGS;
  const base = slugify(wanted) || (type === 'page' ? 'new-page' : 'new-post');
  let slug = reserved.has(base) ? `${base}-${type}` : base;
  for (let n = 2; await slugProblem(type, slug); n += 1) {
    const suffix = `-${n}`;
    slug = `${base.slice(0, 120 - suffix.length).replace(/-+$/g, '')}${suffix}`;
  }
  return slug;
}

// Postgres needs arrays sent to jsonb columns as JSON text, or it reads them as SQL arrays.
const json = (value) => JSON.stringify(value);

const snapshotOf = (row, blocks) => ({
  title: row.title,
  slug: row.slug,
  blocks,
  seo_title: row.seo_title,
  meta_description: row.meta_description,
  social_media_id: row.social_media_id,
  noindex: row.noindex,
  excerpt: row.excerpt,
  featured_media_id: row.featured_media_id,
});

// The settings visitors see. Copied when published, so changing a draft never
// changes the live page's title, address, search text or noindex setting.
const liveMeta = (row) => ({
  title: row.title,
  slug: row.slug,
  seo_title: row.seo_title,
  meta_description: row.meta_description,
  social_media_id: row.social_media_id,
  noindex: row.noindex,
  excerpt: row.excerpt,
  featured_media_id: row.featured_media_id,
  // Menu links change when the page is published, like its other settings.
  show_in_header: Boolean(row.show_in_header),
  show_in_footer: Boolean(row.show_in_footer),
});

const addRevision = (trx, entryId, snapshot, note, staffId) =>
  trx('cms_revisions').insert({ entry_id: entryId, snapshot: json(snapshot), note, created_by: staffId || null });

// Draft and published differ, so staff can see a live page has waiting changes.
const hasUnpublishedChanges = (row) => row.status === 'published' && json(row.draft_blocks) !== json(row.published_blocks);

// Every page or post for the staff list, newest edit first, with its author's name.
async function list(type) {
  const rows = await db('cms_entries as e')
    .leftJoin('staff_users as s', 's.staff_user_id', 'e.author_staff_id')
    .where('e.type', type)
    .orderBy('e.updated_at', 'desc')
    .select('e.entry_id', 'e.type', 'e.slug', 'e.title', 'e.status', 'e.updated_at', 'e.draft_blocks', 'e.published_blocks', 's.full_name as author_name');
  return rows.map(({ draft_blocks, published_blocks, ...row }) => ({
    ...row,
    unpublished_changes: hasUnpublishedChanges({ status: row.status, draft_blocks, published_blocks }),
  }));
}

// All blog categories, for the editor's checkboxes.
async function categories() {
  return db('cms_categories').orderBy('name').select('category_id', 'slug', 'name');
}

// One entry with its categories, for the editor.
async function get(id) {
  if (!Number.isInteger(Number(id)) || Number(id) < 1) return null;
  const row = await db('cms_entries').where({ entry_id: Number(id) }).first();
  if (!row) return null;
  const cats = await db('cms_entry_categories').where({ entry_id: row.entry_id }).pluck('category_id');
  return { ...row, category_ids: cats, unpublished_changes: hasUnpublishedChanges(row) };
}

// A new draft from a title (and for pages, a template). Its address is made from the
// title and kept unique; reserved addresses such as /admin are refused.
async function create({ type, title, template, staffId }) {
  const cleanTitle = String(title || '').trim().slice(0, 160);
  if (!['page', 'post'].includes(type)) throw new Error('Unknown entry type.');
  if (!cleanTitle) return { errors: [{ field: 'title', message: 'Enter a title.' }] };
  const blocks = type === 'page' ? blocksFor(template) : [];
  // Two people creating the same title at once can both see an address as free;
  // the unique index refuses the second, which then simply takes the next one.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = await freeSlug(type, cleanTitle);
    try {
      const [row] = await db('cms_entries')
        .insert({ type, slug, title: cleanTitle, draft_blocks: json(blocks), author_staff_id: staffId || null })
        .returning('entry_id');
      return { entry: await get(row.entry_id) };
    } catch (err) {
      if (err.code !== '23505') throw err;
    }
  }
  return { errors: [{ field: 'title', message: 'Could not find a free address. Try a different title.' }] };
}

const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max);
const orNull = (value) => (value === '' ? null : value);
const mediaId = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const truthy = (value) => value === true || ['on', 'true', '1', 'yes'].includes(String(value));

// Saves the draft. Nothing is written unless every field and block is valid,
// so a half-checked page never replaces a good one. Returns { entry } or
// { errors: [{ field, block, message }] } where `block` is the 1-based
// position of the block the message belongs to.
async function saveDraft(id, fields, staffId) {
  const entry = await get(id);
  if (!entry) return { notFound: true };
  const errors = [];
  const f = fields || {};

  const title = text(f.title, 400);
  if (!title) errors.push({ field: 'title', message: 'Enter a title.' });
  else if (title.length > 160) errors.push({ field: 'title', message: 'The title is too long (160 characters at most).' });

  // A missing slug keeps the current one; an emptied box is a mistake worth saying so.
  const rawSlug = f.slug === undefined ? null : text(f.slug, 200).toLowerCase();
  const slug = rawSlug === null ? entry.slug : slugify(rawSlug);
  // Check the typed text too: "sitemap.xml" would otherwise be tidied into the harmless "sitemap-xml".
  const typedReserved = entry.type === 'page' && rawSlug !== null && RESERVED_PAGE_SLUGS.has(rawSlug);
  const slugError = typedReserved ? `"${rawSlug}" is already used by the SR&C site. Choose a different address.`
    : slug === entry.slug && !RESERVED_PAGE_SLUGS.has(slug) ? null : await slugProblem(entry.type, slug, entry.entry_id);
  if (slugError) errors.push({ field: 'slug', message: slugError });

  const seoTitle = text(f.seo_title, 200);
  if (seoTitle.length > 70) errors.push({ field: 'seo_title', message: 'The title tag is too long (70 characters at most; Google shows about 60).' });
  const meta = text(f.meta_description, 400);
  if (meta.length > 170) errors.push({ field: 'meta_description', message: 'The description is too long (170 characters at most; Google shows about 160).' });
  const excerpt = entry.type === 'post' ? text(f.excerpt, 500) : '';
  if (excerpt.length > 300) errors.push({ field: 'excerpt', message: 'The excerpt is too long (300 characters at most).' });

  const input = typeof f.blocks === 'string' ? safeParse(f.blocks) : f.blocks;
  // Missing content must never be read as "an empty page", or a bad request would wipe the draft.
  if (!Array.isArray(input)) errors.push({ field: 'blocks', message: 'The page content could not be read. Reload the page and try again.' });
  const checked = validateBlocks(input);
  for (const message of checked.errors) {
    const match = /^Block (\d+) \(([^)]*)\): (.*)$/.exec(message);
    errors.push(match ? { block: Number(match[1]), message: match[3] } : { message });
  }
  if (errors.length) return { errors };

  const wantedCategories = entry.type === 'post' ? [].concat(f.category_ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  const newCategory = entry.type === 'post' ? text(f.new_category, 80) : '';

  try {
    await db.transaction(async (trx) => {
      await trx('cms_entries').where({ entry_id: entry.entry_id }).update({
        title,
        slug,
        draft_blocks: json(checked.blocks),
        seo_title: orNull(seoTitle),
        meta_description: orNull(meta),
        social_media_id: mediaId(f.social_media_id),
        noindex: truthy(f.noindex),
        excerpt: entry.type === 'post' ? orNull(excerpt) : null,
        featured_media_id: entry.type === 'post' ? mediaId(f.featured_media_id) : null,
        // Pages only. Left alone when the form does not send them (the classic editor).
        show_in_header: entry.type === 'page' && (f.show_in_header === undefined ? entry.show_in_header : truthy(f.show_in_header)),
        show_in_footer: entry.type === 'page' && (f.show_in_footer === undefined ? entry.show_in_footer : truthy(f.show_in_footer)),
        updated_at: trx.fn.now(),
      });
      if (entry.type === 'post') {
        const ids = new Set(await trx('cms_categories').whereIn('category_id', wantedCategories).pluck('category_id'));
        const catSlug = slugify(newCategory);
        if (catSlug) {
          const found = await trx('cms_categories').where({ slug: catSlug }).first('category_id');
          ids.add(found ? found.category_id : (await trx('cms_categories').insert({ slug: catSlug, name: newCategory }).returning('category_id'))[0].category_id);
        }
        await trx('cms_entry_categories').where({ entry_id: entry.entry_id }).del();
        if (ids.size) await trx('cms_entry_categories').insert([...ids].map((category_id) => ({ entry_id: entry.entry_id, category_id })));
      }
    });
  } catch (err) {
    // Two people saving the same address at once: the unique index decides.
    if (err.code === '23505') return { errors: [{ field: 'slug', message: 'Another entry just took that address. Choose a different one.' }] };
    throw err;
  }
  return { entry: await get(entry.entry_id) };
}

// JSON.parse that returns undefined instead of throwing on bad input.
function safeParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

// Copies the saved draft to the live page and records a version.
async function publish(id, staffId) {
  const entry = await get(id);
  if (!entry) return { notFound: true };
  // Check again here: publish must never trust that the draft was validated earlier.
  const checked = validateBlocks(entry.draft_blocks);
  const errors = checked.errors.map((message) => {
    const match = /^Block (\d+) \(([^)]*)\): (.*)$/.exec(message);
    return match ? { block: Number(match[1]), message: match[3] } : { message };
  });
  const slugError = await slugProblem(entry.type, entry.slug, entry.entry_id);
  if (slugError) errors.push({ field: 'slug', message: slugError });
  if (errors.length) return { errors };
  await db.transaction(async (trx) => {
    await trx('cms_entries').where({ entry_id: entry.entry_id }).update({
      status: 'published',
      published_blocks: json(checked.blocks),
      published_meta: json(liveMeta(entry)),
      published_at: entry.published_at || trx.fn.now(),
      updated_at: trx.fn.now(),
    });
    await addRevision(trx, entry.entry_id, snapshotOf(entry, checked.blocks), 'Published', staffId);
  });
  return { entry: await get(entry.entry_id) };
}

// Takes the page off the public site. The draft and the old published copy are kept.
async function unpublish(id) {
  await db('cms_entries').where({ entry_id: Number(id) }).update({ status: 'draft', updated_at: db.fn.now() });
  return get(id);
}

// Version history, newest first. "Version N" counts from the first one.
async function revisions(id) {
  const rows = await db('cms_revisions as r')
    .leftJoin('staff_users as s', 's.staff_user_id', 'r.created_by')
    .where('r.entry_id', Number(id))
    .orderBy('r.revision_id', 'asc')
    .select('r.revision_id', 'r.note', 'r.created_at', 'r.snapshot', 's.full_name as author_name');
  return rows.map((row, i) => ({ revision_id: row.revision_id, version: i + 1, note: row.note, created_at: row.created_at, author_name: row.author_name, title: row.snapshot.title })).reverse();
}

// Loads an old version as the new draft. The restore is itself a version, so
// it can be undone by restoring the one before it.
async function restore(id, revisionId, staffId) {
  const entry = await get(id);
  if (!entry) return { notFound: true };
  const all = await db('cms_revisions').where({ entry_id: entry.entry_id }).orderBy('revision_id', 'asc').select('revision_id', 'snapshot');
  const index = all.findIndex((r) => r.revision_id === Number(revisionId));
  if (index < 0) return { notFound: true };
  const snap = all[index].snapshot;
  const checked = validateBlocks(snap.blocks);
  // Keep the current address if the old one is reserved or taken now.
  const slug = (await slugProblem(entry.type, snap.slug, entry.entry_id)) ? entry.slug : snap.slug;
  const restored = { ...snapshotOf(entry, checked.blocks), ...snap, slug, blocks: checked.blocks };
  await db.transaction(async (trx) => {
    await trx('cms_entries').where({ entry_id: entry.entry_id }).update({
      title: restored.title,
      slug,
      draft_blocks: json(checked.blocks),
      seo_title: restored.seo_title || null,
      meta_description: restored.meta_description || null,
      social_media_id: restored.social_media_id || null,
      noindex: Boolean(restored.noindex),
      excerpt: restored.excerpt || null,
      featured_media_id: restored.featured_media_id || null,
      updated_at: trx.fn.now(),
    });
    await addRevision(trx, entry.entry_id, restored, `Restored from version ${index + 1}`, staffId);
  });
  return { entry: await get(entry.entry_id), version: index + 1 };
}

// Deletes an entry for good; its revisions go with it (ON DELETE CASCADE in the migration).
async function remove(id) {
  return db('cms_entries').where({ entry_id: Number(id) }).del();
}

// A private copy to start from: always a draft, with its own address.
async function duplicate(id, staffId) {
  const entry = await get(id);
  if (!entry) return { notFound: true };
  const title = `Copy of ${entry.title}`.slice(0, 160);
  const slug = await freeSlug(entry.type, `${entry.slug}-copy`);
  const [row] = await db('cms_entries').insert({
    type: entry.type, slug, title,
    draft_blocks: json(entry.draft_blocks),
    seo_title: entry.seo_title, meta_description: entry.meta_description,
    social_media_id: entry.social_media_id, noindex: entry.noindex,
    excerpt: entry.excerpt, featured_media_id: entry.featured_media_id,
    author_staff_id: staffId || null,
  }).returning('entry_id');
  if (entry.category_ids.length) await db('cms_entry_categories').insert(entry.category_ids.map((category_id) => ({ entry_id: row.entry_id, category_id })));
  return { entry: await get(row.entry_id) };
}

// For the AI helper: keeps what the page looked like before an AI edit.
async function snapshotBeforeAi(id, staffId) {
  const entry = await get(id);
  if (!entry) return null;
  await addRevision(db, entry.entry_id, snapshotOf(entry, entry.draft_blocks), 'Before AI edit', staffId);
  return true;
}

module.exports = {
  RESERVED_PAGE_SLUGS, slugify, slugProblem, list, categories, get, create, saveDraft, publish, unpublish,
  revisions, restore, remove, duplicate, snapshotBeforeAi,
};
