// Gives story entries a short title, so the success stories page can list
// them with a heading people can scan. The story itself stays in `note`.

exports.up = async (knex) => {
  await knex.schema.alterTable('field_entries', (t) => {
    t.string('story_title', 120);
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('field_entries', (t) => {
    t.dropColumn('story_title');
  });
};
