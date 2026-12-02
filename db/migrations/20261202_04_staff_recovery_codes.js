// Why: Staff who lose the phone with their authenticator app need a way back
// in that is still two-factor. Each account gets one-time recovery codes;
// only a SHA-256 hash of each code is stored (see services/recoveryCodes.js).
exports.up = async (knex) => {
  await knex.schema.createTable('staff_recovery_codes', (t) => {
    t.increments('recovery_code_id');
    t.integer('staff_user_id').notNullable().references('staff_users.staff_user_id').onDelete('CASCADE');
    t.string('code_hash', 64).notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    // Set when the code is used; a used code never works again.
    t.timestamp('used_at');
    t.unique(['staff_user_id', 'code_hash']);
  });
  // Why: Keep staff credentials out of Supabase's public API, like every other staff table.
  await knex.raw('ALTER TABLE staff_recovery_codes ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('staff_recovery_codes');
};
