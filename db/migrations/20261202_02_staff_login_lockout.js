// Why: The per-address sign-in limit does not stop a password guesser who
// changes address. These columns lock one account after repeated failures,
// whatever address they come from (see services/loginLockout.js).
exports.up = async (knex) => {
  await knex.schema.alterTable('staff_users', (t) => {
    t.integer('failed_login_count').notNullable().defaultTo(0);
    // When the current run of failures began; older runs are forgotten.
    t.timestamp('failed_login_started_at');
    t.timestamp('locked_until');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('staff_users', (t) => {
    t.dropColumn('failed_login_count');
    t.dropColumn('failed_login_started_at');
    t.dropColumn('locked_until');
  });
};
