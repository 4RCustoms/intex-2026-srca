// The university project board beyond the list of problems: teams apply,
// staff score each application against four criteria, and an approved team
// gets funding released in stages, each after a progress report.
// The site records funding; it never moves money.
//
// Adds four tables and changes nothing that exists.

const staff = 'staff_users.staff_user_id';

exports.up = async (knex) => {
  await knex.schema.createTable('university_applications', (t) => {
    t.increments('application_id');
    t.integer('problem_id').notNullable().references('university_problems.problem_id');
    t.string('team_name', 160).notNullable();
    t.string('university', 160).notNullable();
    t.string('contact_name', 120).notNullable();
    t.string('contact_email', 254).notNullable();
    t.text('members').notNullable();
    t.text('proposal').notNullable();
    // Shown to staff as To score, Approved, Not selected, Withdrawn.
    t.enu('status', ['to_score', 'approved', 'declined', 'withdrawn']).notNullable().defaultTo('to_score');
    t.text('decision_note');
    // The inquiry saved with the application, so staff can reply from the CRM.
    t.integer('inquiry_id').references('inquiries.inquiry_id').onDelete('SET NULL');
    t.boolean('is_sample').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.integer('decided_by').references(staff);
    t.timestamp('decided_at', { useTz: true });
    t.index(['problem_id']);
    t.index(['status']);
  });

  // One row per reviewer per application. Each criterion is 1 to 5:
  // fit with the need, feasibility, team skills, cost and timeline.
  await knex.schema.createTable('university_scores', (t) => {
    t.increments('score_id');
    t.integer('application_id').notNullable().references('university_applications.application_id').onDelete('CASCADE');
    t.integer('reviewer_id').notNullable().references(staff);
    t.smallint('fit_score').notNullable();
    t.smallint('feasibility_score').notNullable();
    t.smallint('skills_score').notNullable();
    t.smallint('cost_score').notNullable();
    t.text('comment');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['application_id', 'reviewer_id']);
    for (const col of ['fit_score', 'feasibility_score', 'skills_score', 'cost_score']) t.check('?? between 1 and 5', [col]);
  });

  // Funding for an approved team, in stages. Amounts are whole US cents, as
  // online_gifts stores them. Shown to staff as Pending, Due, Released.
  await knex.schema.createTable('university_milestones', (t) => {
    t.increments('milestone_id');
    t.integer('application_id').notNullable().references('university_applications.application_id').onDelete('CASCADE');
    t.string('title', 160).notNullable();
    t.date('due_on');
    t.integer('amount_cents').notNullable();
    t.check('?? > 0', ['amount_cents']);
    t.enu('status', ['planned', 'report_received', 'released']).notNullable().defaultTo('planned');
    t.integer('released_by').references(staff);
    t.timestamp('released_at', { useTz: true });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['application_id']);
  });

  await knex.schema.createTable('university_progress_reports', (t) => {
    t.increments('report_id');
    t.integer('milestone_id').notNullable().references('university_milestones.milestone_id').onDelete('CASCADE');
    t.text('summary').notNullable();
    t.timestamp('submitted_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.integer('received_by').references(staff);
    t.index(['milestone_id']);
  });

  // Keeps the Supabase public API from reading the tables (see INTEGRATION.md).
  for (const table of ['university_applications', 'university_scores', 'university_milestones', 'university_progress_reports']) {
    await knex.raw(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  }
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('university_progress_reports');
  await knex.schema.dropTableIfExists('university_milestones');
  await knex.schema.dropTableIfExists('university_scores');
  await knex.schema.dropTableIfExists('university_applications');
};
