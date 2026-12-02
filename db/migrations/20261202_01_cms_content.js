// Pages and blog posts written in the admin editor. Content is stored as
// blocks (see services/cms/blocks.js); the public site draws each block with
// a theme template, so staff never write HTML layout.
exports.up = async (knex) => {
  await knex.schema.createTable('cms_entries', (t) => {
    t.increments('entry_id');
    t.enu('type', ['page', 'post'], { useNative: true, enumName: 'cms_entry_type' }).notNullable();
    t.string('slug', 120).notNullable();
    t.string('title', 160).notNullable();
    // Draft and published copies are kept apart so staff can edit a live page
    // without visitors seeing half-finished work.
    t.enu('status', ['draft', 'published'], { useNative: true, enumName: 'cms_entry_status' }).notNullable().defaultTo('draft');
    t.jsonb('draft_blocks').notNullable().defaultTo('[]');
    t.jsonb('published_blocks'); // null until the first publish
    t.string('seo_title', 70);
    t.string('meta_description', 170);
    t.integer('social_media_id'); // photo for link previews
    t.boolean('noindex').notNullable().defaultTo(false);
    t.string('excerpt', 300); // posts only
    t.integer('featured_media_id'); // posts only
    t.integer('author_staff_id').references('staff_users.staff_user_id');
    t.timestamp('published_at');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    // A page and a post may share a slug because they live at different addresses (/slug and /blog/slug).
    t.unique(['type', 'slug']);
  });

  await knex.schema.createTable('cms_revisions', (t) => {
    t.increments('revision_id');
    t.integer('entry_id').notNullable().references('cms_entries.entry_id').onDelete('CASCADE');
    t.jsonb('snapshot').notNullable(); // title, slug, blocks, SEO fields, excerpt, featured_media_id
    t.string('note', 160); // 'Published', 'Restored from version N', 'Before AI edit'
    t.integer('created_by').references('staff_users.staff_user_id');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['entry_id', 'revision_id']);
  });

  await knex.schema.createTable('cms_categories', (t) => {
    t.increments('category_id');
    t.string('slug', 80).notNullable().unique();
    t.string('name', 80).notNullable();
  });

  await knex.schema.createTable('cms_entry_categories', (t) => {
    t.integer('entry_id').notNullable().references('cms_entries.entry_id').onDelete('CASCADE');
    t.integer('category_id').notNullable().references('cms_categories.category_id').onDelete('CASCADE');
    t.primary(['entry_id', 'category_id']);
  });

  // Same rule as the other admin tables: the app connects as the database
  // owner, so this only blocks Supabase's public API.
  for (const table of ['cms_entries', 'cms_revisions', 'cms_categories', 'cms_entry_categories']) {
    await knex.raw(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  }
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('cms_entry_categories');
  await knex.schema.dropTableIfExists('cms_categories');
  await knex.schema.dropTableIfExists('cms_revisions');
  await knex.schema.dropTableIfExists('cms_entries');
  await knex.raw('DROP TYPE IF EXISTS cms_entry_status');
  await knex.raw('DROP TYPE IF EXISTS cms_entry_type');
};
