// What the field app needs: who recorded each entry and when (phone time),
// and the photos taken with it.
//
// Photos are stored in the database, not on disk. Beanstalk instances are
// replaced on every deploy, so files written to disk would disappear, and the
// phone already shrinks each photo to about 200 KB before sending it.

exports.up = async (knex) => {
  await knex.schema.alterTable('field_entries', (t) => {
    t.integer('recorded_by').references('staff_users.staff_user_id');
    // When staff pressed Save on the phone, which can be days before sync.
    t.timestamp('recorded_at', { useTz: true });
  });

  await knex.schema.createTable('field_photos', (t) => {
    // Made on the phone, like entry_id, so a retried upload is ignored.
    t.uuid('photo_id').primary();
    t.uuid('entry_id').notNullable().references('field_entries.entry_id').onDelete('CASCADE');
    t.binary('bytes').notNullable();
    t.integer('width').notNullable();
    t.integer('height').notNullable();
    t.integer('size_bytes').notNullable();
    t.boolean('shows_people').notNullable().defaultTo(false);
    t.integer('uploaded_by').notNullable().references('staff_users.staff_user_id');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['entry_id']);
  });
  await knex.raw('ALTER TABLE field_photos ENABLE ROW LEVEL SECURITY');

  // Consent for a field photo is a normal consent event with target_key
  // "field:<photo_id>". The key column is long enough already (120).
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('field_photos');
  await knex.schema.alterTable('field_entries', (t) => {
    t.dropColumn('recorded_by');
    t.dropColumn('recorded_at');
  });
};
