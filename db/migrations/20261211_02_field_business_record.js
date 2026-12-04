// A third field record: "Business" (record_type = 'business'). Wages,
// materials and other costs of running a business, and its monthly numbers,
// are recorded on it instead of on People Served or a Project Visit
// (docs/FIELD_APP_V2.md, section I).
//
// Only the check on record_type changes. No column is added, dropped or
// changed, and no existing row is touched. No IF EXISTS on the drop: if the
// check has another name, this must fail loudly instead of leaving two checks.

exports.up = async (knex) => {
  await knex.raw('ALTER TABLE field_entries DROP CONSTRAINT field_entries_record_type_check');
  await knex.raw("ALTER TABLE field_entries ADD CONSTRAINT field_entries_record_type_check CHECK (record_type IN ('visit', 'served', 'business'))");
};

exports.down = async (knex) => {
  // Business records are real reports. Going back would mean deleting them
  // or changing what they are, so refuse and say what to do instead.
  const { n } = await knex('field_entries').where({ record_type: 'business' }).count('* as n').first();
  if (Number(n) > 0) {
    throw new Error(`Cannot roll back 20261211_02_field_business_record: ${n} field report(s) have record_type 'business'. They would break the old check. Keep this migration, or move those reports by hand first.`);
  }
  await knex.raw('ALTER TABLE field_entries DROP CONSTRAINT field_entries_record_type_check');
  await knex.raw("ALTER TABLE field_entries ADD CONSTRAINT field_entries_record_type_check CHECK (record_type IN ('visit', 'served'))");
};
