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
    // Why SET NULL: deleting the inquiry must not delete the application.
    t.integer('inquiry_id').references('inquiries.inquiry_id').onDelete('SET NULL');
    // Why: Sample rows from the seed file are marked, so they are never mistaken for a real team.
    t.boolean('is_sample').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    // No ON DELETE rule on staff: accounts are deactivated, never deleted, so the name stays on the record.
    t.integer('decided_by').references(staff);
    t.timestamp('decided_at', { useTz: true });
    // Indexed because the staff pages count applications per problem and sort by status.
    t.index(['problem_id']);
    t.index(['status']);
  });

  // One row per reviewer per application. Each criterion is 1 to 5:
  // fit with the need, feasibility, team skills, cost and timeline.
  await knex.schema.createTable('university_scores', (t) => {
    t.increments('score_id');
    // Why CASCADE, here and on the two tables below: scores, funding stages and
    // reports mean nothing without the application they belong to.
    t.integer('application_id').notNullable().references('university_applications.application_id').onDelete('CASCADE');
    t.integer('reviewer_id').notNullable().references(staff);
    t.smallint('fit_score').notNullable();
    t.smallint('feasibility_score').notNullable();
    t.smallint('skills_score').notNullable();
    t.smallint('cost_score').notNullable();
    t.text('comment');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    // A reviewer changes their one row; they cannot score the same team twice.
    t.unique(['application_id', 'reviewer_id']);
    // The database refuses a score outside 1 to 5 even if a form check is missed.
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

  // A progress report recorded against one funding stage. The staff page
  // refuses to release a stage's funding until a report exists for it.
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
  // Dropped in the reverse order they were made, because each table points at
  // one made before it.
  await knex.schema.dropTableIfExists('university_progress_reports');
  await knex.schema.dropTableIfExists('university_milestones');
  await knex.schema.dropTableIfExists('university_scores');
  await knex.schema.dropTableIfExists('university_applications');
};
