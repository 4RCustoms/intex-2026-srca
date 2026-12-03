// Where a field report was made, in words. Staff type it on the phone when
// GPS cannot be read (no sky, location switched off, a timeout). It sits
// beside latitude and longitude in the Review Queue and is never shown on the
// public site. Nullable with no default, so existing rows are untouched.

exports.up = async (knex) => {
  await knex.schema.alterTable('field_entries', (t) => {
    // Why no notNullable(): it is filled in only when GPS cannot be read.
    t.string('place_text', 200);
  });
};

// Undo drops only this column, so a rollback leaves the rest of field_entries
// as it was. Any place text typed in the meantime is lost.
exports.down = async (knex) => {
  await knex.schema.alterTable('field_entries', (t) => {
    t.dropColumn('place_text');
  });
};
