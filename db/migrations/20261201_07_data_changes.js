// A record of every edit, new record and deletion made from the admin Data
// Tables page: who, when, and the old and new values. Nothing is lost if a
// change was a mistake, because a deleted record is kept here as JSON.

exports.up = async (knex) => {
  await knex.schema.createTable('data_changes', (t) => {
    t.increments('change_id');
    t.string('table_name', 60).notNullable();
    // The record's key as text, so one column fits integer and UUID keys.
    t.string('row_key', 80).notNullable();
    t.enu('action', ['insert', 'update', 'delete']).notNullable();
    // Set for an update: which column changed. For an insert or a delete the
    // whole record is stored as JSON in new_value or old_value instead.
    t.string('column_name', 60);
    t.text('old_value');
    t.text('new_value');
    t.integer('staff_user_id').notNullable().references('staff_users.staff_user_id');
    t.timestamp('changed_at').notNullable().defaultTo(knex.fn.now());
    t.index(['table_name', 'row_key']);
  });
  // Supabase publishes tables through its own web API unless row level
  // security is on. This table holds record contents, so keep it closed.
  await knex.raw('ALTER TABLE data_changes ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('data_changes');
};
