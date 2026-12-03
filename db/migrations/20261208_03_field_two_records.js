// The field app now saves two kinds of record: a Project Visit and People
// Served (docs/FIELD_APP_V2.md, section A).
//
// Nothing existing is dropped or renamed. Every new column on field_entries
// is nullable with no default, so reports from the old app are untouched and
// keep counting in the public numbers exactly as before. entry_type still
// says which public figure a row feeds; record_type says which form made it.

exports.up = async (knex) => {
  await knex.schema.alterTable('field_entries', (t) => {
    // Null on old rows and on story rows.
    t.enu('record_type', ['visit', 'served']);
    // Set on a story row made from a record, so the office can find the record.
    t.uuid('parent_entry_id').references('field_entries.entry_id').onDelete('SET NULL');
    // The account whose sign-in sent it. recorded_by is who saved it on the phone.
    t.integer('sent_by').references('staff_users.staff_user_id');
    t.enu('visit_status', ['on_track', 'needs_attention', 'complete']);
    // First day of the month the monthly business numbers are for.
    t.date('business_month');
    t.enu('served_mode', ['named', 'headcount']);
    t.enu('activity_kind', ['service', 'funded']);
    t.enu('spending_type', ['school_fees', 'school_supplies']);
    // Total spent on a funded record, in Solomon Islands dollars.
    t.decimal('amount', 12, 2);
    // "Other notes": for the office only, never shown in public.
    t.text('extra_note');
    t.index(['parent_entry_id']);
  });
  await knex.raw('ALTER TABLE field_entries ADD CONSTRAINT field_entries_amount_check CHECK (amount >= 0)');

  // A receipt is a photo of a paper receipt. It is kept apart from other
  // photos so it is never offered for a public page.
  await knex.schema.alterTable('field_photos', (t) => {
    t.text('kind').notNullable().defaultTo('photo');
  });
  await knex.raw("ALTER TABLE field_photos ADD CONSTRAINT field_photos_kind_check CHECK (kind IN ('photo', 'receipt'))");

  // People served. Their names are private: only admins and the field app
  // read them. The key is made on the phone so a person added with no signal
  // can be named on a report straight away.
  await knex.schema.createTable('people', (t) => {
    t.uuid('person_id').primary();
    t.string('first_name', 60).notNullable();
    // Family or village name.
    t.string('family_name', 80).notNullable();
    t.enu('age_group', ['adult', 'child']).notNullable();
    // Who agreed to the name being recorded (a parent or guardian for a child).
    t.string('consent_given_by', 120).notNullable();
    t.date('consent_given_at').notNullable();
    t.integer('created_by').notNullable().references('staff_users.staff_user_id');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    // Set by hand for now when someone asks to be taken off the list.
    t.timestamp('removed_at', { useTz: true });
  });
  // A short number made by the server, shown as P-0142 to staff who may not see names.
  await knex.raw('ALTER TABLE people ADD COLUMN person_no serial NOT NULL UNIQUE');

  // Paid workers. They are never counted as people served.
  await knex.schema.createTable('workers', (t) => {
    t.uuid('worker_id').primary();
    t.string('full_name', 120).notNullable();
    t.integer('created_by').notNullable().references('staff_users.staff_user_id');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  // Which people are named on which record.
  await knex.schema.createTable('entry_people', (t) => {
    t.uuid('entry_id').notNullable().references('field_entries.entry_id').onDelete('CASCADE');
    t.uuid('person_id').notNullable().references('people.person_id');
    t.primary(['entry_id', 'person_id']);
    t.index(['person_id']);
  });

  // Raw materials bought, one row per item.
  await knex.schema.createTable('entry_materials', (t) => {
    t.uuid('material_id').primary();
    t.uuid('entry_id').notNullable().references('field_entries.entry_id').onDelete('CASCADE');
    t.string('item', 120).notNullable();
    t.decimal('quantity', 10, 2).notNullable();
    t.decimal('unit_price', 12, 2).notNullable();
    t.index(['entry_id']);
  });
  await knex.raw('ALTER TABLE entry_materials ADD CONSTRAINT entry_materials_quantity_check CHECK (quantity > 0)');
  await knex.raw('ALTER TABLE entry_materials ADD CONSTRAINT entry_materials_unit_price_check CHECK (unit_price >= 0)');

  // Wages paid, one row per worker.
  await knex.schema.createTable('entry_wages', (t) => {
    t.uuid('wage_id').primary();
    t.uuid('entry_id').notNullable().references('field_entries.entry_id').onDelete('CASCADE');
    t.uuid('worker_id').notNullable().references('workers.worker_id');
    t.decimal('hours', 7, 2).notNullable();
    t.decimal('amount', 12, 2).notNullable();
    t.index(['entry_id']);
  });
  await knex.raw('ALTER TABLE entry_wages ADD CONSTRAINT entry_wages_hours_check CHECK (hours > 0)');
  await knex.raw('ALTER TABLE entry_wages ADD CONSTRAINT entry_wages_amount_check CHECK (amount >= 0)');

  // Like the other field tables: no access through a hosted database's public API.
  for (const table of ['people', 'workers', 'entry_people', 'entry_materials', 'entry_wages']) {
    await knex.raw(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  }
};

// Rows the new app made stay in field_entries: their entry_type is one the
// old check already allows. Only the new details are lost.
exports.down = async (knex) => {
  // In this order, because of the foreign keys.
  for (const table of ['entry_wages', 'entry_materials', 'entry_people', 'workers', 'people']) {
    await knex.schema.dropTable(table);
  }
  await knex.schema.alterTable('field_photos', (t) => {
    t.dropColumn('kind');
  });
  await knex.schema.alterTable('field_entries', (t) => {
    for (const column of ['record_type', 'parent_entry_id', 'sent_by', 'visit_status', 'business_month', 'served_mode', 'activity_kind', 'spending_type', 'amount', 'extra_note']) {
      t.dropColumn(column);
    }
  });
};
