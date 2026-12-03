// Corrections to a field report the office already has.
//
// A sent report is never overwritten from the phone. When the phone holds a
// changed copy, staff choose on the phone which version to keep, and what
// they keep arrives as one row here. It waits (pending) until an editor
// accepts it (the changed items are then written to field_entries, with the
// before and after in the Audit Log) or dismisses it. Rows are only ever
// added and decided, never edited or deleted by the app.

exports.up = async (knex) => {
  await knex.schema.createTable('field_entry_corrections', (t) => {
    // Made on the phone, so sending the same correction twice adds one row.
    t.uuid('correction_id').primary();
    t.uuid('entry_id').notNullable().references('field_entries.entry_id').onDelete('CASCADE');
    // The field sign-in that sent it.
    t.integer('sent_by').notNullable().references('staff_users.staff_user_id');
    // The changed items only, for example { "note": "...", "headcount": 20 }.
    t.jsonb('fields').notNullable();
    t.enu('status', ['pending', 'accepted', 'dismissed']).notNullable().defaultTo('pending');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.integer('decided_by').references('staff_users.staff_user_id');
    t.timestamp('decided_at', { useTz: true });
    t.index(['entry_id']);
    t.index(['status']);
  });
  // Like the other field tables: no access through a hosted database's public API.
  await knex.raw('ALTER TABLE field_entry_corrections ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTable('field_entry_corrections');
};
