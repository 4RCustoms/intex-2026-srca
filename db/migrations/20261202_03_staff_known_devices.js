// Why: To notice a sign-in from a browser a staff member has never used
// before, remember the browsers each account has signed in from. Only a
// hash of a random browser ID is stored, never the browser details.
exports.up = async (knex) => {
  await knex.schema.createTable('staff_known_devices', (t) => {
    t.increments('known_device_id');
    t.integer('staff_user_id').notNullable().references('staff_users.staff_user_id').onDelete('CASCADE');
    // SHA-256 of the random ID in the srca_device cookie.
    t.string('device_hash', 64).notNullable();
    t.timestamp('first_seen_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('last_seen_at').notNullable().defaultTo(knex.fn.now());
    t.unique(['staff_user_id', 'device_hash']);
  });
  // Why: Keep staff security data out of Supabase's public API, like every other staff table.
  await knex.raw('ALTER TABLE staff_known_devices ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('staff_known_devices');
};
