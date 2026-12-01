// Online gifts through Stripe Checkout, and the admin switch that turns the
// Give page on. Off by default: SRCA decides when it can accept gifts (see
// docs/DONATIONS.md for why, mainly US tax deductibility).

exports.up = async (knex) => {
  // Small key/value settings staff change from admin, starting with
  // donations_mode: off, test or live.
  await knex.schema.createTable('site_settings', (t) => {
    t.string('key', 60).primary();
    t.text('value').notNullable();
    t.integer('updated_by').references('staff_users.staff_user_id');
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('donations', (t) => {
    t.increments('donation_id');
    // The Stripe payment this row came from: a PaymentIntent for a one-time
    // gift, an Invoice for each month of a monthly gift. Unique, so the
    // webhook and the thank-you page can both record a gift without doubling it.
    t.string('stripe_ref', 80).notNullable().unique();
    t.string('stripe_session_id', 80);
    t.string('stripe_subscription_id', 80);
    t.enu('frequency', ['once', 'monthly']).notNullable();
    t.integer('amount_cents').notNullable();
    t.string('currency', 3).notNullable().defaultTo('usd');
    t.string('payment_method', 30); // card, us_bank_account, ...
    t.string('donor_name', 120);
    t.string('donor_email', 254);
    // Matched to the CRM by email when that person has written to SRCA.
    t.integer('contact_id').references('contacts.contact_id');
    t.boolean('livemode').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['created_at']);
  });

  await knex.raw('ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY');
  await knex.raw('ALTER TABLE donations ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('donations');
  await knex.schema.dropTableIfExists('site_settings');
};
