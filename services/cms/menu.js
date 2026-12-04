// Links the page builder adds to the site's menus: published pages ticked
// "Show in the header" or "Show in the footer", and whether the blog has
// anything to read yet (the Blog link only shows once a post is published).
//
// Every public page needs this, so the answer is kept for 30 seconds. A change
// made on this server clears it at once (clear()); with two servers the other
// one catches up within those 30 seconds.

const db = require('../../db/knex');

// What the menus get when the page builder adds nothing. Staff and field pages use it too,
// because they skip the lookup (app.js).
const EMPTY = { header: [], footer: [], blog: false };
let cache = { at: 0, value: null };
// Why: A failed lookup is logged once, not on every page view.
let warned = false;

// Reads the menu links from the database (see the cache note at the top).
async function load() {
  const [pages, post] = await Promise.all([
    db('cms_entries').where({ type: 'page', status: 'published' }).whereNotNull('published_blocks')
      .select('slug', 'title', 'show_in_header', 'show_in_footer', 'published_meta').orderBy('title'),
    db('cms_entries').where({ type: 'post', status: 'published' }).whereNotNull('published_blocks').first('entry_id'),
  ]);
  // Visitors see the settings as they were when the page was published
  // (published_meta), the same rule the page itself follows.
  const live = pages.map((row) => ({ ...row, ...(row.published_meta || {}) }));
  const link = (row) => ({ href: `/${row.slug}`, label: row.title });
  return {
    header: live.filter((row) => row.show_in_header).map(link),
    footer: live.filter((row) => row.show_in_footer).map(link),
    blog: Boolean(post),
  };
}

// The menu links for a page, from the 30-second cache when it is fresh.
async function get() {
  if (cache.value && Date.now() - cache.at < 30000) return cache.value;
  try {
    cache = { at: Date.now(), value: await load() };
  } catch (error) {
    // The menus must never take a public page down (for example before the
    // migration has run): fall back to the built-in links only.
    if (!warned) console.error('Could not load menu links from the page builder:', error.message);
    warned = true;
    cache = { at: Date.now(), value: EMPTY };
  }
  return cache.value;
}

// Called after a publish or a change on the Menus screen, so this server shows the change on the next page load.
const clear = () => { cache = { at: 0, value: null }; };

// The links that are always in the menus, for the staff Menus screen
// (/admin/menus), so staff see the whole menu in one place. They are written
// in views/partials/top.ejs (header) and views/partials/bottom.ejs (footer);
// change them there and here together.
const BUILT_IN = {
  header: [
    { label: 'About Us: Our Mission', href: '/about' }, { label: 'About Us: Our Work', href: '/our-work' }, { label: 'About Us: Our Businesses', href: '/businesses' },
    { label: 'Impact Map', href: '/impact-map' }, { label: 'Accountability', href: '/accountability' },
    // Same order as the bar: Get Involved is a text link, Contact Us is the yellow button.
    { label: 'Get Involved', href: '/get-involved' },
    { label: 'Blog', href: '/blog', note: 'Shows once a post is published' },
    { label: 'Contact Us', href: '/contact', note: 'The yellow button' },
  ],
  footer: [
    { label: 'Our Work', href: '/our-work' }, { label: 'Impact Map', href: '/impact-map' }, { label: 'Businesses', href: '/businesses' },
    { label: 'Our Mission', href: '/about' }, { label: 'Accountability', href: '/accountability' }, { label: 'Get Involved', href: '/get-involved' },
    { label: 'University Projects', href: '/university-projects' }, { label: 'Blog', href: '/blog', note: 'Shows once a post is published' },
    { label: 'Contact', href: '/contact' }, { label: 'Privacy', href: '/privacy' },
  ],
};

// Why whereNotNull('published_blocks'): only a page with a published copy can be shown to visitors.
const published = (query) => query.where({ type: 'page', status: 'published' }).whereNotNull('published_blocks');

// Every published page with its menu ticks as visitors see them now (the
// same published_meta rule as load() above), for the Menus screen.
async function pages() {
  const rows = await published(db('cms_entries')).select('entry_id', 'slug', 'title', 'show_in_header', 'show_in_footer', 'published_meta');
  return rows
    .map((row) => ({ ...row, ...(row.published_meta || {}), entry_id: row.entry_id }))
    .map((row) => ({ entry_id: row.entry_id, title: row.title, href: `/${row.slug}`, header: Boolean(row.show_in_header), footer: Boolean(row.show_in_footer) }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

// Sets one published page's menu ticks from the Menus screen, at once: the
// columns the page builder's tick boxes read, and the published copy visitors
// see, are changed together so the two never disagree. Nothing else about the
// page is touched (its draft, its text and its "updated" time stay as they
// were). Returns false when the page is not published.
async function setFlags(trx, entryId, { header, footer }) {
  const changed = await published(trx('cms_entries')).where({ entry_id: entryId }).update({
    show_in_header: header,
    show_in_footer: footer,
    published_meta: trx.raw("coalesce(published_meta, '{}'::jsonb) || jsonb_build_object('show_in_header', ?::boolean, 'show_in_footer', ?::boolean)", [header, footer]),
  });
  return changed === 1;
}

module.exports = { get, clear, EMPTY, BUILT_IN, pages, setFlags };
