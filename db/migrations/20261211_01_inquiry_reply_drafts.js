// Saved AI reply drafts for the inquiry page (Kyle's Note 1, 3 Dec 2026).
// The first draft is made once and kept, so a reload or a second staff member
// does not ask Google again. Each "Draft again with AI" adds a row.
// used_in_note_id is set when a reply that began as this draft is sent, so the
// Activity list can say "Started from an AI draft."
// Why ON DELETE CASCADE: when the retention job deletes an old closed inquiry
// (services/retention.js), its drafts go with it.

exports.up = async (knex) => {
  await knex.schema.createTable('inquiry_reply_drafts', (t) => {
    t.increments('reply_draft_id');
    t.integer('inquiry_id').notNullable().references('inquiries.inquiry_id').onDelete('CASCADE');
    t.text('body').notNullable();
    // auto: made when the page opened. again: "Draft again with AI".
    t.string('kind', 10).notNullable().defaultTo('auto');
    // The staff member whose page open or button press asked for the draft.
    t.integer('requested_by_user_id').references('staff_users.staff_user_id').onDelete('SET NULL');
    t.integer('used_in_note_id').references('inquiry_notes.inquiry_note_id').onDelete('SET NULL');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['inquiry_id', 'created_at']);
  });
  // Keeps the Supabase public API from reading the table (see INTEGRATION.md).
  await knex.raw('ALTER TABLE inquiry_reply_drafts ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('inquiry_reply_drafts');
};
