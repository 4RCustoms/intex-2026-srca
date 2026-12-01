// Adds a school report to field entries, so the Education page can show
// students enrolled and tuition paid instead of jobs and businesses, which
// mean nothing there.

exports.up = async (knex) => {
  // Both figures come from the same termly report, so they always describe
  // the same term.
  await knex.schema.alterTable('field_entries', (t) => {
    t.integer('students_enrolled');
    t.decimal('tuition_paid', 12, 2);
  });

  // Knex stores entry_type as text with a check constraint. Postgres cannot
  // add a value to that check, so it is replaced with one that allows the
  // new type.
  await knex.raw(`
    ALTER TABLE field_entries DROP CONSTRAINT field_entries_entry_type_check;
    ALTER TABLE field_entries ADD CONSTRAINT field_entries_entry_type_check
      CHECK (entry_type IN ('visit', 'people_served', 'business_metrics', 'story', 'school_report'));
  `);
};

exports.down = async (knex) => {
  await knex('field_entries').where('entry_type', 'school_report').del();
  await knex.raw(`
    ALTER TABLE field_entries DROP CONSTRAINT field_entries_entry_type_check;
    ALTER TABLE field_entries ADD CONSTRAINT field_entries_entry_type_check
      CHECK (entry_type IN ('visit', 'people_served', 'business_metrics', 'story'));
  `);
  await knex.schema.alterTable('field_entries', (t) => {
    t.dropColumn('students_enrolled');
    t.dropColumn('tuition_paid');
  });
};
