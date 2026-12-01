// First schema: only what the public site and inquiry form need.
// The IS 402 normalization work may rename or split these; change them with a
// new migration, never by editing this file after it is merged.

exports.up = async (knex) => {
  await knex.schema.createTable('pillars', (t) => {
    t.increments('pillar_id');
    t.string('slug', 40).notNullable().unique();
    t.string('name', 80).notNullable();
    t.text('summary').notNullable();
    t.text('goal').notNullable();
    t.integer('sort_order').notNullable().defaultTo(0);
  });

  // Projects and SR&C businesses share a table because field staff record
  // entries against either one from the same dropdown.
  await knex.schema.createTable('projects', (t) => {
    t.increments('project_id');
    t.integer('pillar_id').notNullable().references('pillars.pillar_id');
    t.string('slug', 80).notNullable().unique();
    t.string('name', 120).notNullable();
    t.enu('kind', ['project', 'business']).notNullable();
    t.text('description').notNullable();
    t.string('province', 60).notNullable();
    t.decimal('latitude', 9, 6);
    t.decimal('longitude', 9, 6);
    t.date('start_date');
    // Lets us label seeded content on the public site until real data exists.
    t.boolean('is_sample').notNullable().defaultTo(false);
  });

  await knex.schema.createTable('field_entries', (t) => {
    // The phone creates this ID offline. The server uses it to ignore a
    // repeated sync, so one entry can never be saved twice.
    t.uuid('entry_id').primary();
    t.integer('project_id').notNullable().references('projects.project_id');
    t.enu('entry_type', ['visit', 'people_served', 'business_metrics', 'story']).notNullable();
    t.date('entry_date').notNullable();
    t.integer('people_served');
    t.integer('employees');
    t.integer('hours_worked');
    t.decimal('monthly_revenue', 12, 2);
    t.decimal('latitude', 9, 6);
    t.decimal('longitude', 9, 6);
    t.text('note');
    t.enu('review_status', ['pending', 'approved', 'rejected']).notNullable().defaultTo('pending');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['review_status', 'entry_type']);
  });

  // One row per person. Repeat submitters are matched by email so the CRM
  // shows one contact with several inquiries.
  await knex.schema.createTable('contacts', (t) => {
    t.increments('contact_id');
    t.string('email', 254).notNullable().unique();
    t.string('full_name', 120).notNullable();
    t.string('phone', 40);
    t.string('organization', 160);
    t.string('country', 60).notNullable();
    t.string('state_region', 60);
    t.boolean('newsletter_opt_in').notNullable().defaultTo(false);
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('inquiries', (t) => {
    t.increments('inquiry_id');
    t.integer('contact_id').notNullable().references('contacts.contact_id');
    t.enu('inquiry_type', ['donor', 'funder', 'university', 'business', 'volunteer', 'other']).notNullable();
    t.string('giving_range', 40);
    t.string('university_program', 160);
    t.text('message').notNullable();
    t.boolean('consent_to_contact').notNullable();
    t.string('source_page', 200).notNullable();
    t.enu('status', ['new', 'contacted', 'in_conversation', 'partner_donor', 'closed']).notNullable().defaultTo('new');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

  // Multi-select answers get their own tables so each row holds one value.
  await knex.schema.createTable('inquiry_pillars', (t) => {
    t.integer('inquiry_id').notNullable().references('inquiries.inquiry_id').onDelete('CASCADE');
    t.integer('pillar_id').notNullable().references('pillars.pillar_id');
    t.primary(['inquiry_id', 'pillar_id']);
  });

  await knex.schema.createTable('inquiry_support_types', (t) => {
    t.integer('inquiry_id').notNullable().references('inquiries.inquiry_id').onDelete('CASCADE');
    t.enu('support_type', ['funding', 'student_projects', 'mentoring', 'expertise', 'in_kind']).notNullable();
    t.primary(['inquiry_id', 'support_type']);
  });
};

exports.down = async (knex) => {
  for (const table of ['inquiry_support_types', 'inquiry_pillars', 'inquiries', 'contacts', 'field_entries', 'projects', 'pillars']) {
    await knex.schema.dropTableIfExists(table);
  }
};
