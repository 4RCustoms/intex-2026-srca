// Adds the "employee" role: a field-only account. It can sign in to the field
// app at /field/ and nowhere else (services/staffAccounts.js, canUseAdmin).
// No IF EXISTS on the drop: if the check has another name, this must fail
// loudly instead of leaving two checks behind.

exports.up = async (knex) => {
  await knex.raw('ALTER TABLE staff_users DROP CONSTRAINT staff_users_role_check');
  await knex.raw("ALTER TABLE staff_users ADD CONSTRAINT staff_users_role_check CHECK (role IN ('admin', 'editor', 'viewer', 'employee'))");
};

exports.down = async (knex) => {
  // A field-only person must not turn into an office viewer, so they are
  // switched off as well as moved to a role the old check allows.
  await knex.raw("UPDATE staff_users SET role = 'viewer', is_active = false WHERE role = 'employee'");
  await knex.raw('ALTER TABLE staff_users DROP CONSTRAINT staff_users_role_check');
  await knex.raw("ALTER TABLE staff_users ADD CONSTRAINT staff_users_role_check CHECK (role IN ('admin', 'editor', 'viewer'))");
};
