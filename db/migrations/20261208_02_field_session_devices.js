// One field sign-in is one phone. These columns let an admin tell phones
// apart on the Active sessions page and end just one of them:
// - device_label: "Chrome on Android", worked out at sign-in.
// - last_used_at: when the phone last talked to the server (updated at most
//   once an hour, so a busy phone does not write on every request).
// expires_at stays and now means "400 days after the last use".

exports.up = async (knex) => {
  await knex.schema.alterTable('field_sessions', (t) => {
    t.text('device_label');
    t.timestamp('last_used_at', { useTz: true });
    // The sessions page and "sign out everywhere" look phones up by person.
    t.index(['staff_user_id'], 'field_sessions_staff_user_id_index');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('field_sessions', (t) => {
    t.dropIndex(['staff_user_id'], 'field_sessions_staff_user_id_index');
    t.dropColumn('device_label');
    t.dropColumn('last_used_at');
  });
};
