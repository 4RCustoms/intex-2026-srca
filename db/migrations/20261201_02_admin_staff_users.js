// Add the identities needed by the staff-only admin area without changing public-site records.
exports.up = async (knex) => { // Keep schema creation ordered with the existing Knex migrations.
  await knex.schema.createTable('staff_users', (table) => { // Store staff accounts separately from public contacts.
    table.increments('staff_user_id').primary(); // Give each account a stable internal identifier.
    table.string('email', 254).notNullable().unique(); // Use email as the staff sign-in name and prevent duplicate accounts.
    table.string('full_name', 120).notNullable(); // Show staff names in the admin interface and audit records.
    table.string('password_hash', 255).notNullable(); // Store only a one-way password hash, never a recoverable password.
    table.enu('role', ['admin', 'editor', 'viewer']).notNullable().defaultTo('viewer'); // Require explicit privilege elevation for staff.
    table.text('totp_secret_ciphertext'); // Encrypt the authenticator secret because sign-in must verify future codes.
    table.boolean('totp_enabled').notNullable().defaultTo(false); // Keep un-enrolled accounts out of authenticated routes.
    table.bigInteger('last_totp_counter'); // Prevent a successful authenticator code from being replayed.
    table.boolean('is_active').notNullable().defaultTo(true); // Let administrators revoke an account without deleting its history.
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now()); // Record when the account was provisioned.
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now()); // Track account changes without exposing passwords.
  }); // Finish creating the staff identity table.

  await knex.schema.createTable('staff_sessions', (table) => { // Persist sessions so sign-ins survive app restarts and load balancing.
    table.string('sid').primary(); // Use the opaque session identifier as the session row key.
    table.json('sess').notNullable(); // Store the server-side session payload, never in the browser cookie.
    table.timestamp('expire').notNullable().index(); // Let the session store find expired rows efficiently.
  }); // Finish creating the shared session table.
  await knex.raw('ALTER TABLE staff_users ENABLE ROW LEVEL SECURITY'); // Block Supabase's public API roles because staff credential tables have no public policies.
  await knex.raw('ALTER TABLE staff_sessions ENABLE ROW LEVEL SECURITY'); // Keep opaque session contents out of Supabase's public API as well.
}; // Finish applying the staff authentication schema.

// Remove only the tables this migration owns if a local rollback is needed.
exports.down = async (knex) => { // Preserve migration rollback support for development databases.
  await knex.schema.dropTableIfExists('staff_sessions'); // Remove sessions before accounts to reverse creation order.
  await knex.schema.dropTableIfExists('staff_users'); // Remove staff identities created by this migration.
}; // Finish rolling back the staff authentication schema.
