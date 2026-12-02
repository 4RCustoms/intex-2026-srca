// Photos staff upload for pages and blog posts. The image files live on disk
// or in S3 (see services/cms/media.js); this table is the record of them.
exports.up = async (knex) => {
  await knex.schema.createTable('cms_media', (t) => {
    t.increments('media_id');
    // Where the variants are kept. Chosen per photo, so photos uploaded before
    // a bucket was set up keep working when it is.
    t.enu('storage', ['local', 's3']).notNullable();
    t.string('base_key', 200).notNullable(); // path prefix of the variants, e.g. uploads/12
    t.string('original_name', 200); // the file name staff chose; shown only in admin
    t.integer('width').notNullable(); // of the largest variant
    t.integer('height').notNullable();
    t.jsonb('widths').notNullable(); // every variant width, e.g. [480, 960, 1600]
    t.string('alt_text', 200).notNullable(); // required: it is what people who cannot see the photo hear
    t.boolean('shows_people').notNullable().defaultTo(false); // true means it needs recorded consent before it is public
    t.integer('uploaded_by').references('staff_users.staff_user_id');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  // The app connects as the database owner; this blocks Supabase's public API.
  await knex.raw('ALTER TABLE cms_media ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('cms_media');
};
