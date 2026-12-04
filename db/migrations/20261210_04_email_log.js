// A record of every email the site tries to send, for the Emails screen
// (/admin/emails): who it went to, what kind it was, its subject and whether
// it was sent. services/email.js writes one row per attempt and nothing ever
// changes a row.
// Why no message text: a setup email holds a one-time link and a reply holds
// what staff wrote to a person. The kind and subject are enough to answer
// "did it go?", so the body is never stored.
// Why ON DELETE CASCADE: when the retention job deletes an old closed inquiry
// (services/retention.js), the record of emails to that person goes with it.

exports.up = async (knex) => {
  await knex.schema.createTable('email_log', (t) => {
    t.increments('email_log_id');
    t.string('to_address', 254).notNullable();
    // auto_reply, staff_notice, owner_notice, staff_reply, account_setup,
    // field_ready, lockout, security_alert or other (KINDS in services/email.js).
    t.string('kind', 40).notNullable();
    t.string('subject', 200).notNullable();
    // Empty for emails that are not about an inquiry, such as an account setup link.
    t.integer('inquiry_id').references('inquiries.inquiry_id').onDelete('CASCADE');
    t.enu('status', ['sent', 'not_sent']).notNullable();
    // Why it was not sent, in plain words. Never the mail service's own
    // message, which can contain the address.
    t.string('reason', 200);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    // The Emails screen lists newest first, and deleting an inquiry looks up its emails by inquiry_id.
    t.index(['created_at']);
    t.index(['inquiry_id']);
  });
  // Keeps the Supabase public API from reading the table (see INTEGRATION.md).
  await knex.raw('ALTER TABLE email_log ENABLE ROW LEVEL SECURITY');
};

exports.down = async (knex) => {
  // The migration only added this table, so undoing it only drops the table.
  await knex.schema.dropTableIfExists('email_log');
};
