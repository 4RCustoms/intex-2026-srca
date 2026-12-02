// A live page's title, address, search text and noindex setting used to be
// the same columns the editor changes while drafting, so saving a draft of a
// published page changed (or broke) the live page at once. This keeps a copy
// of those fields from the moment of publishing; the public site reads it.
exports.up = async (knex) => {
  await knex.schema.alterTable('cms_entries', (t) => {
    t.jsonb('published_meta'); // null until the first publish
  });
  // Pages published before this change: their live settings are what they have now.
  await knex.raw(`
    UPDATE cms_entries SET published_meta = jsonb_build_object(
      'title', title, 'slug', slug, 'seo_title', seo_title, 'meta_description', meta_description,
      'social_media_id', social_media_id, 'noindex', noindex, 'excerpt', excerpt, 'featured_media_id', featured_media_id)
    WHERE published_blocks IS NOT NULL`);
};

exports.down = async (knex) => {
  await knex.schema.alterTable('cms_entries', (t) => {
    t.dropColumn('published_meta');
  });
};
