// The field app's own sign-in, separate from the admin session. A phone that
// is lost or shared can then only reach the field app, never the CRM, and its
// sign-in ends on its own schedule (see services/fieldSessions.js).
// Only a hash of each token is stored, so a copy of this table cannot be used
// to sign in.

exports.up = async (knex) => {
  await knex.schema.createTable('field_sessions', (t) => {
    t.increments('field_session_id');
    t.string('token_hash', 64).notNullable().unique();
    t.integer('staff_user_id').notNullable().references('staff_users.staff_user_id').onDelete('CASCADE');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('revoked_at', { useTz: true });
    t.index(['expires_at']);
  });
  await knex.raw('ALTER TABLE field_sessions ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('field_sessions');
};
