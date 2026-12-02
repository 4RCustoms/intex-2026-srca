// Why: Anyone can type any email into the public form. When the email already
// belongs to a contact, the details sent with the form are kept here instead
// of overwriting the saved contact, so staff decide what to merge.
exports.up = async (knex) => {
  await knex.schema.alterTable('inquiries', (t) => {
    // Null when the form created a new contact or matched it exactly.
    t.jsonb('submitted_details');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('inquiries', (t) => {
    t.dropColumn('submitted_details');
  });
};
