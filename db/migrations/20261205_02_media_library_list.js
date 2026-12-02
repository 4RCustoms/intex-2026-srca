// The Media page lists every photo and video as one list with an on/off
// switch for each (Megan, 1 Dec 2026).
//
// cms_media (uploads): `in_use` false takes the item out of the page builder.
// For anything uploaded from now on it also hides it on the public site. Items
// already in the library (`keep_where_used`) keep showing on the pages that
// use them today, so switching one off never breaks a live page. `kind` is
// 'image' or 'video'. Videos are stored as uploaded (one MP4 file, no widths).
//
// site_photos: the 20 photos SRCA sent, which live in services/photos.js.
// Switching one off only stops it being picked for new pages; the places the
// site already uses it keep showing it. `shows_people` makes them searchable.
const SITE_PHOTOS = [
  // [key, shows people]
  ['community-beach', true], ['village-water', false], ['school-uniforms', true], ['classroom', true],
  ['water-tank-sink', true], ['water-tank-crew', true], ['wash-station', true], ['home-before', false],
  ['home-after', false], ['home-construction', false], ['work-crew', true], ['laying-pipe', true],
  ['business-class', true], ['field-officers', true], ['office-team', true], ['founders', true],
  ['founders-portrait', true], ['girl-baby', true], ['girl-baby-cutout', true], ['village-visit', true],
];

exports.up = async (knex) => {
  await knex.schema.alterTable('cms_media', (t) => {
    // Why: Everything already uploaded starts switched on, so no page loses a photo.
    t.boolean('in_use').notNullable().defaultTo(true);
    t.boolean('keep_where_used').notNullable().defaultTo(false);
    t.string('kind', 10).notNullable().defaultTo('image');
    t.bigInteger('bytes'); // size of the stored original (videos) or largest variant (photos)
    t.decimal('duration_seconds', 10, 2); // videos only
  });
  await knex('cms_media').update({ keep_where_used: true });
  await knex.raw("ALTER TABLE cms_media ADD CONSTRAINT cms_media_kind_check CHECK (kind IN ('image', 'video'))");
  await knex.schema.createTable('site_photos', (t) => {
    t.string('photo_key', 60).primary();
    t.boolean('in_use').notNullable().defaultTo(true);
    t.boolean('shows_people').notNullable().defaultTo(true);
    t.integer('updated_by').references('staff_users.staff_user_id');
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw('ALTER TABLE site_photos ENABLE ROW LEVEL SECURITY');
  await knex('site_photos').insert(SITE_PHOTOS.map(([photo_key, shows_people]) => ({ photo_key, shows_people })));
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('site_photos');
  await knex.raw('ALTER TABLE cms_media DROP CONSTRAINT IF EXISTS cms_media_kind_check');
  await knex.schema.alterTable('cms_media', (t) => {
    t.dropColumn('in_use');
    t.dropColumn('keep_where_used');
    t.dropColumn('kind');
    t.dropColumn('bytes');
    t.dropColumn('duration_seconds');
  });
};
