// Links the page builder adds to the site's menus: published pages ticked
// "Show in the header" or "Show in the footer", and whether the blog has
// anything to read yet (the Blog link only shows once a post is published).
//
// Every public page needs this, so the answer is kept for 30 seconds. A change
// made on this server clears it at once (clear()); with two servers the other
// one catches up within those 30 seconds.

const db = require('../../db/knex');

const EMPTY = { header: [], footer: [], blog: false };
let cache = { at: 0, value: null };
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

const clear = () => { cache = { at: 0, value: null }; };

module.exports = { get, clear, EMPTY };
