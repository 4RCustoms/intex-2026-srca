// Lets staff choose, per page, whether it is linked from the site's header
// menu and from the footer (ticked in the page builder's Page tab). Without
// these a published page was live but nothing linked to it.

exports.up = async (knex) => {
  await knex.schema.alterTable('cms_entries', (t) => {
    t.boolean('show_in_header').notNullable().defaultTo(false);
    t.boolean('show_in_footer').notNullable().defaultTo(false);
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('cms_entries', (t) => {
    t.dropColumn('show_in_header');
    t.dropColumn('show_in_footer');
  });
};
