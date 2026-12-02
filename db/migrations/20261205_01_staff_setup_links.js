// One-time setup links for staff accounts made on the Staff Accounts page.
// The admin never sets or sees a password: the new person opens the link,
// picks their own password and adds the authenticator. The same link resets
// access for someone who forgot their password or lost their phone.
exports.up = async (knex) => {
  await knex.schema.alterTable('staff_users', (t) => {
    // Why: Only a SHA-256 of the link's token is stored, so a database copy cannot be used to finish setup.
    t.string('setup_token_hash', 64).unique();
    t.timestamp('setup_expires_at');
    // Why: The new authenticator waits here until setup is finished, so a
    // reset link does not break the person's current authenticator early.
    t.text('setup_totp_ciphertext');
    t.timestamp('password_changed_at');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('staff_users', (t) => {
    t.dropColumn('setup_token_hash');
    t.dropColumn('setup_expires_at');
    t.dropColumn('setup_totp_ciphertext');
    t.dropColumn('password_changed_at');
  });
};
