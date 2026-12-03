// Public side of the page and blog editor: loads published entries and draws
// them with the theme templates in views/blocks. Staff content never decides
// layout; each block type has one template, so every page looks like the rest
// of the site.

const db = require('../../db/knex');
const org = require('../org');
const seo = require('../seo');
const results = require('../results');
const { validateBlocks, mediaIds, BLOCK_TYPES } = require('./blocks');

const SUFFIX = ` | ${org.name}`;
const POSTS_PER_PAGE = 10;

// Part of the photo library lives in another module. If it is not installed
// yet, pages simply show no CMS photos. require.resolve only checks that the
// file exists, so a real error inside the media module is not hidden.
let getMedia = null;
try {
  require.resolve('./media');
  getMedia = require('./media').getMediaMap;
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

// { [media_id]: { src, srcset, width, height, alt } }. The media module leaves
// out photos with no consent. If it fails we show no photos rather than risk
// showing one without permission.
async function mediaMap(ids) {
  const wanted = [...new Set(ids.filter(Boolean))];
  if (!getMedia || !wanted.length) return {};
  try {
    return (await getMedia(wanted)) || {};
  } catch (error) {
    console.error('Could not load photos for a page:', error);
    return {};
  }
}

// ---------- Loading ----------

const published = (type) => db('cms_entries as e').where({ 'e.type': type, 'e.status': 'published' }).whereNotNull('e.published_blocks');

// What visitors see is the settings saved at publish time (published_meta),
// not whatever the editor is drafting now. Rows from before that column
// existed have none and fall back to their own fields.
const LIVE_FIELDS = ['title', 'slug', 'seo_title', 'meta_description', 'social_media_id', 'noindex', 'excerpt', 'featured_media_id'];
const live = (row) => {
  const meta = row && row.published_meta;
  if (!meta) return row;
  const out = { ...row };
  for (const key of LIVE_FIELDS) if (key in meta) out[key] = meta[key];
  return out;
};
const liveSlug = (slug) => (query) => query.whereRaw("coalesce(e.published_meta->>'slug', e.slug) = ?", [slug]);

// A published page by its live address. Visitors get the published version only; drafts never show.
async function loadPage(slug) {
  const row = await liveSlug(slug)(published('page')).first();
  return row ? live(row) : null;
}

// Adds each post's category list (one query for the whole list).
async function withCategories(posts) {
  if (!posts.length) return posts;
  const rows = await db('cms_entry_categories as ec')
    .join('cms_categories as c', 'c.category_id', 'ec.category_id')
    .whereIn('ec.entry_id', posts.map((p) => p.entry_id))
    .select('ec.entry_id', 'c.slug', 'c.name')
    .orderBy('c.name');
  return posts.map((p) => ({ ...p, categories: rows.filter((r) => r.entry_id === p.entry_id).map(({ slug, name }) => ({ slug, name })) }));
}

// A published blog post by its live address.
async function loadPost(slug) {
  const post = await published('post')
    .leftJoin('staff_users as u', 'u.staff_user_id', 'e.author_staff_id')
    .modify(liveSlug(slug))
    .select('e.*', 'u.full_name as author_name')
    .first();
  return post ? (await withCategories([live(post)]))[0] : null;
}

const postColumns = ['e.entry_id', 'e.slug', 'e.title', 'e.excerpt', 'e.featured_media_id', 'e.published_at', 'e.created_at', 'e.published_meta'];
const newestFirst = (query) => query.orderByRaw('e.published_at desc nulls last').orderBy('e.entry_id', 'desc');

// A blog category by its address, for /blog/category/:slug.
async function loadCategory(slug) {
  return (await db('cms_categories').where({ slug }).first()) || null;
}

// One page of the blog, newest first. Returns { posts, page, pages, total }.
async function listPosts({ page = 1, categoryId = null } = {}) {
  const base = () => {
    const query = published('post');
    if (categoryId) query.whereIn('e.entry_id', db('cms_entry_categories').where({ category_id: categoryId }).select('entry_id'));
    return query;
  };
  const { total } = await base().count({ total: '*' }).first();
  const pages = Math.max(1, Math.ceil(Number(total) / POSTS_PER_PAGE));
  const rows = await newestFirst(base().select(postColumns)).limit(POSTS_PER_PAGE).offset((page - 1) * POSTS_PER_PAGE);
  return { posts: await withCategories(rows.map(live)), page, pages, total: Number(total) };
}

// The newest published posts, for 'Latest from the blog' (leaving out the post being read).
async function latestPosts(count, exceptId = null) {
  const query = published('post').select(postColumns).limit(count);
  if (exceptId) query.whereNot('e.entry_id', exceptId);
  return withCategories((await newestFirst(query)).map(live));
}

// Published, indexable entries for the sitemap.
async function sitemapEntries() {
  const rows = await db('cms_entries').where({ status: 'published' }).whereNotNull('published_blocks').select('type', 'slug', 'noindex', 'published_meta', 'updated_at').orderBy('entry_id');
  return rows.map(live).filter((row) => !row.noindex).map(({ type, slug, updated_at }) => ({ type, slug, updated_at }));
}

// ---------- Rendering ----------

// YouTube and Vimeo links (already checked by validateBlocks) turned into the
// address of the player. The page never loads it until the visitor presses play.
function videoEmbed(url) {
  const youtube = /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/i.exec(url);
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}?autoplay=1&rel=0`;
  const vimeo = /^https:\/\/(?:www\.)?vimeo\.com\/(\d+)/i.exec(url);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1` : null;
}

const entryPath = (entry) => (entry.type === 'post' ? `/blog/${entry.slug}` : `/${entry.slug}`);
const absolute = (siteUrl, src) => (/^https?:\/\//i.test(src) ? src : siteUrl + src);

// Draws one page or post. Used by the public routes and by the admin preview
// (preview: true shows the draft and is never indexed). canvas: true is the
// page builder's view of the draft: the same templates, with each block
// wrapped so the builder can select, move and drop elements around it.
async function renderEntry(req, res, entry, { preview = false, canvas = false } = {}) {
  const siteUrl = res.locals.siteUrl;
  const isPost = entry.type === 'post';
  // Blocks were cleaned when saved; cleaning again costs little and means text
  // edited straight in the database still cannot add scripts.
  const { blocks } = validateBlocks(preview ? entry.draft_blocks : entry.published_blocks);

  // A post opened from the admin preview has no author or categories loaded yet.
  if (isPost && entry.categories === undefined) {
    const [withCats] = await withCategories([entry]);
    entry = { ...withCats };
    if (entry.author_staff_id && entry.author_name === undefined) {
      const author = await db('staff_users').where({ staff_user_id: entry.author_staff_id }).first('full_name');
      entry.author_name = author ? author.full_name : null;
    }
  }

  // Load only what this page's blocks use.
  const has = (type) => blocks.some((b) => b.type === type);
  const wanted = Math.max(0, ...blocks.filter((b) => b.type === 'latest_posts').map((b) => Number(b.data.count) || 3));
  const [headline, businesses, latest] = await Promise.all([
    has('results') ? results.headline() : null,
    has('businesses') ? results.businesses() : null,
    wanted ? latestPosts(wanted, isPost ? entry.entry_id : null) : [],
  ]);
  const media = await mediaMap([...mediaIds(blocks), ...latest.map((p) => p.featured_media_id), entry.featured_media_id, entry.social_media_id]);

  const path = entryPath(entry);
  const first = blocks[0];
  const heroFirst = !isPost && !!first && first.type === 'hero';
  const faqItems = blocks.filter((b) => b.type === 'faq').flatMap((b) => b.data.items);
  // Why: A share picture or a post's photo must be an image, never a library video.
  const photoOf = (id) => (media[id] && media[id].kind !== 'video' ? media[id] : null);
  const social = photoOf(entry.social_media_id) || photoOf(entry.featured_media_id);
  const description = entry.meta_description || entry.excerpt || org.description;
  const crumbs = isPost
    ? [{ name: 'Blog', path: '/blog' }, { name: entry.title, path }]
    : [{ name: entry.title, path }];

  // The shared header builds the JSON-LD graph itself; this hands it the
  // post and FAQ details so no template builds schema by hand.
  const posting = isPost && {
    headline: entry.title,
    description,
    path,
    image: photoOf(entry.featured_media_id) && absolute(siteUrl, photoOf(entry.featured_media_id).src),
    datePublished: entry.published_at || entry.created_at,
    dateModified: entry.updated_at,
    author: entry.author_name,
  };
  const schema = { ...seo, graphFor: (options) => seo.graphFor({ ...options, posting, faq: faqItems }) };

  if (preview) res.set('Cache-Control', 'no-store');
  res.render(isPost ? 'public/blog-post' : 'public/cms-page', {
    title: entry.seo_title || entry.title + SUFFIX,
    description,
    noindex: preview || entry.noindex,
    canonical: siteUrl + path,
    // A preview is served from an /admin address; it must still look like the public page.
    adminPage: false,
    currentPath: path,
    shareImage: social ? social.src : undefined,
    crumbs,
    seo: schema,
    entry,
    blocks,
    heroFirst,
    overHero: heroFirst,
    media,
    extras: { headline, businesses, latest },
    cms: { imageSeen: false },
    videoEmbed,
    pageUrl: siteUrl + path,
    preview,
    canvas,
    blockTypes: BLOCK_TYPES,
  });
}

module.exports = { renderEntry, loadPage, loadPost, loadCategory, listPosts, latestPosts, sitemapEntries, mediaMap, POSTS_PER_PAGE };
