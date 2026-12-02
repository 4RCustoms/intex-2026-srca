// Brook changed the short name shown on the site from "SRCA" to "SR&C"
// (2 Dec 2026). The code now says SR&C, but text already saved in the shared
// database (business descriptions, field notes, CMS pages) still says SRCA,
// and seeds never re-run there. This rewrites that saved text.
//
// Only site content staff wrote is touched. Visitor inquiries, staff notes and
// CMS revision history are left as written, since they are a record.
// Rich text in CMS blocks is HTML, so the ampersand is written as &amp; there.

const TEXT_COLUMNS = [
  ['pillars', ['summary', 'goal']],
  ['projects', ['name', 'description']],
  ['field_entries', ['note', 'story_title']],
  ['university_problems', ['title', 'description']],
  ['cms_entries', ['title', 'seo_title', 'meta_description', 'excerpt']],
  ['cms_media', ['alt_text']],
];
const BLOCK_COLUMNS = ['draft_blocks', 'published_blocks', 'published_meta'];
const WORD = /\bSRCA\b/g;

// Walk a CMS block tree; keys named html or *_html hold HTML.
function rename(value, key = '') {
  if (typeof value === 'string') return value.replace(WORD, /(^|_)html$/.test(key) ? 'SR&amp;C' : 'SR&C');
  if (Array.isArray(value)) return value.map((item) => rename(item, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v, k)]));
  return value;
}

exports.up = async (knex) => {
  await knex.transaction(async (trx) => {
    for (const [table, columns] of TEXT_COLUMNS) {
      for (const column of columns) {
        // Same length (4 characters), so no column limit can be exceeded.
        await trx(table).where(column, 'like', '%SRCA%').update({ [column]: knex.raw("regexp_replace(??, '\\mSRCA\\M', 'SR&C', 'g')", [column]) });
      }
    }
    const rows = await trx('cms_entries').select('entry_id', ...BLOCK_COLUMNS);
    for (const row of rows) {
      const changes = {};
      for (const column of BLOCK_COLUMNS) {
        if (row[column] == null || !JSON.stringify(row[column]).includes('SRCA')) continue;
        changes[column] = JSON.stringify(rename(row[column]));
      }
      if (Object.keys(changes).length) await trx('cms_entries').where({ entry_id: row.entry_id }).update(changes);
    }
  });
};

// Not reversed: staff may have typed SR&C themselves since, and a blind swap
// back would change their words too.
exports.down = async () => {};
