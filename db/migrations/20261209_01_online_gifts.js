// Online gifts paid through Stripe Checkout, and the admin switch for the
// Give page. The page ships switched off (team decision, 2 Dec 2026): see
// docs/DONATIONS.md.
//
// Why "online_gifts" and not "donations": `donations` (20261207_01) already
// holds the gifts staff type in on Data Tables for the Accountability page.
// That table has no giver and is public as totals. This one is filled only by
// Stripe, holds the giver's name and email, and is never shown to the public.
// This migration does not touch `donations`.

exports.up = async (knex) => {
  // Small key/value settings an admin changes on the Giving screen:
  // giving_mode (off, test or live) and giving_live_checklist.
  await knex.schema.createTable('site_settings', (t) => {
    t.string('key', 60).primary();
    t.text('value').notNullable();
    t.integer('updated_by').references('staff_users.staff_user_id');
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('online_gifts', (t) => {
    t.increments('online_gift_id');
    // The Stripe payment this row came from: a PaymentIntent for a one-time
    // gift, an Invoice for each month of a monthly gift. Unique, so the
    // webhook and the thank-you page can both record a gift without doubling it.
    t.string('stripe_ref', 80).notNullable().unique();
    t.string('stripe_session_id', 80);
    t.string('stripe_subscription_id', 80);
    t.enu('frequency', ['once', 'monthly']).notNullable();
    // Whole cents, not a decimal number, so adding gifts up never has rounding errors.
    t.integer('amount_cents').notNullable();
    t.string('currency', 3).notNullable().defaultTo('usd');
    t.string('payment_method', 30); // card, us_bank_account, ...
    t.string('donor_name', 120);
    t.string('donor_email', 254);
    // Matched to the CRM by email when that person has written to SR&C.
    t.integer('contact_id').references('contacts.contact_id');
    // False for a gift made with Stripe test keys: no real money moved.
    t.boolean('livemode').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    // The Giving screen lists the newest gifts first.
    t.index(['created_at']);
  });

  // Keeps the Supabase public API from reading the tables (see INTEGRATION.md).
  await knex.raw('ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY');
  await knex.raw('ALTER TABLE online_gifts ENABLE ROW LEVEL SECURITY');
};

// Undoes up() in reverse order. Only the two tables made here are dropped,
// and their row level security goes with them. `donations` is left as it was.
exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('online_gifts');
  await knex.schema.dropTableIfExists('site_settings');
};
