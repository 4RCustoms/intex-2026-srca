// Public pages and blog made in the editor. Mounted after every other public
// route, so a built-in page (/about, /contact, ...) always wins over an
// editor page with the same address. Anything not found or not published
// falls through to the site's 404 page.

const express = require('express');
const org = require('../../services/org');
const cms = require('../../services/cms/public');

const router = express.Router();
const SUFFIX = ` | ${org.name}`;
const SLUG = /^[a-z0-9-]+$/;

// A blog list: all posts, or one category's. base is the address of page 1.
async function renderList(req, res, next, { base, heading, title, description, crumbs, categoryId }) {
  const asked = Number.parseInt(String(req.query.page || '1'), 10);
  const page = Number.isInteger(asked) && asked > 0 ? asked : 1;
  const list = await cms.listPosts({ page, categoryId });
  if (page > list.pages) return next(); // beyond the last page: 404
  const media = await cms.mediaMap(list.posts.map((p) => p.featured_media_id));
  const pageUrl = (n) => (n > 1 ? `${base}?page=${n}` : base);
  res.render('public/blog', {
    crumbs,
    title: (page > 1 ? `${title}, page ${page}` : title) + SUFFIX,
    description,
    canonical: res.locals.siteUrl + pageUrl(page),
    heading,
    categoryPage: Boolean(categoryId),
    media,
    cms: { imageSeen: false },
    pageUrl,
    ...list,
  });
}

// The blog list. renderList (above) loads one page of published posts and their photos.
router.get('/blog', (req, res, next) =>
  renderList(req, res, next, {
    base: '/blog',
    heading: 'Blog',
    title: 'Blog',
    description: 'News and stories from SR&C and the communities it works with in the Solomon Islands.',
    crumbs: [{ name: 'Blog', path: '/blog' }],
  })
);

// Posts in one category. SLUG.test rejects odd addresses before any database query.
router.get('/blog/category/:slug', async (req, res, next) => {
  const category = SLUG.test(req.params.slug) && (await cms.loadCategory(req.params.slug));
  if (!category) return next();
  const base = `/blog/category/${category.slug}`;
  return renderList(req, res, next, {
    base,
    heading: category.name,
    title: `${category.name} | Blog`,
    description: `SR&C blog posts about ${category.name.toLowerCase()}.`,
    crumbs: [{ name: 'Blog', path: '/blog' }, { name: category.name, path: base }],
    categoryId: category.category_id,
  });
});

// One published post. Unknown slugs fall through (next()) to the site's 404 page.
router.get('/blog/:slug', async (req, res, next) => {
  const post = SLUG.test(req.params.slug) && (await cms.loadPost(req.params.slug));
  if (!post) return next();
  return cms.renderEntry(req, res, post, { preview: false });
});

// Any page made in the page builder, at /<slug>. Mounted after every fixed route in
// app.js, so a builder page can never take over an address like /about or /admin;
// services/cms/entries.js also refuses reserved slugs when a page is named.
router.get('/:slug', async (req, res, next) => {
  const page = SLUG.test(req.params.slug) && (await cms.loadPage(req.params.slug));
  if (!page) return next();
  return cms.renderEntry(req, res, page, { preview: false });
});

module.exports = router;
