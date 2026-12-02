// Why: Record each request to a decoy URL so staff can see when bots probe the site.
exports.up = async (knex) => {
  await knex.schema.createTable('security_decoy_events', (t) => {
    t.increments('decoy_event_id');
    // Why: The path is always one of the fixed decoys in services/decoys.js, never raw visitor input.
    t.string('decoy_path', 80).notNullable();
    t.string('http_method', 10).notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    // Why: The admin page lists the newest events first and counts by path.
    t.index(['created_at']);
    t.index(['decoy_path', 'created_at']);
  });
  // Why: Keep security events out of Supabase's public API, like every other staff-only table.
  await knex.raw('ALTER TABLE security_decoy_events ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('security_decoy_events');
};
