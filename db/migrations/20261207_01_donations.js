// Gifts SR&C has received, entered by staff on the Data Tables page. The
// public Accountability dashboard adds these up, so the table holds only what
// a public total needs: date, amount, kind of giver and area of work. Names
// and contact details stay in the CRM (contacts, inquiries) and are never
// copied here, so no query on this table can show who gave.

exports.up = async (knex) => {
  await knex.schema.createTable('donations', (t) => {
    t.increments('donation_id');
    t.date('received_on').notNullable();
    // US dollars, because most givers are in the US; staff convert other
    // currencies on the day the gift arrives.
    t.decimal('amount_usd', 12, 2).notNullable();
    t.check('?? > 0', ['amount_usd']);
    t.enu('source_type', ['individual', 'foundation', 'business', 'government', 'other']).notNullable();
    // Empty when the giver did not choose an area: shown as "General support".
    t.integer('pillar_id').references('pillars.pillar_id');
    t.boolean('is_sample').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['received_on']);
  });
  // Keeps the Supabase public API from reading the table (see INTEGRATION.md).
  await knex.raw('ALTER TABLE donations ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('donations');
};
