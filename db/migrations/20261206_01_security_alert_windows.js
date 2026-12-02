// Why: Admins get one email about decoy hits per 15-minute window. With two
// app servers, both notice the same window; the one that adds its row here
// first sends the email and the other sees the row and stays quiet.
exports.up = async (knex) => {
  await knex.schema.createTable('security_alert_windows', (t) => {
    t.timestamp('window_start').primary();
    t.integer('hit_count').notNullable();
    t.timestamp('sent_at').notNullable().defaultTo(knex.fn.now());
  });
  // Why: Keep staff security data out of Supabase's public API, like every other staff table.
  await knex.raw('ALTER TABLE security_alert_windows ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('security_alert_windows');
};
