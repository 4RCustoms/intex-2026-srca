// Lets an admin mark a project or business as finished without deleting it.
// A project with field reports cannot be deleted, because its reports feed
// the public numbers, so "finished" is how staff close it.
//
// Nullable with no default: every existing project stays active. Nothing on
// the public site or in the field app reads this column yet.

// Why a date and not a yes/no: it also records when the project was closed.
exports.up = async (knex) => {
  await knex.schema.alterTable('projects', (t) => {
    t.date('finished_on');
  });
};

// Undo removes only this column. The finish dates are lost; nothing else on the project changes.
exports.down = async (knex) => {
  await knex.schema.alterTable('projects', (t) => {
    t.dropColumn('finished_on');
  });
};
