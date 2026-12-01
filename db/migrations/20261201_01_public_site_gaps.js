// Adds what the rest of the public site needs: monthly costs so a business
// page can show progress toward covering its own costs, and the open problems
// listed on the university project board.

exports.up = async (knex) => {
  // Reported with revenue in the same monthly business report, so both
  // figures come from one approved entry and always describe the same month.
  await knex.schema.alterTable('field_entries', (t) => {
    t.decimal('monthly_costs', 12, 2);
  });

  // Staff will add and close problems from admin. Applications, rubric scores
  // and milestone payments get their own tables when admin exists.
  await knex.schema.createTable('university_problems', (t) => {
    t.increments('problem_id');
    t.string('slug', 80).notNullable().unique();
    t.string('title', 160).notNullable();
    t.text('description').notNullable();
    t.string('skills', 200).notNullable();
    t.integer('pillar_id').notNullable().references('pillars.pillar_id');
    t.integer('project_id').references('projects.project_id');
    t.enu('status', ['open', 'team_selected', 'closed']).notNullable().defaultTo('open');
    t.date('posted_on').notNullable();
    t.boolean('is_sample').notNullable().defaultTo(false);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('university_problems');
  await knex.schema.alterTable('field_entries', (t) => {
    t.dropColumn('monthly_costs');
  });
};
