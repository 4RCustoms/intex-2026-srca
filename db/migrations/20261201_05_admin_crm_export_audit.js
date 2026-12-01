// Why: Preserve who exported CRM data without copying contact details into the audit history.
exports.up = async (knex) => { // Why: Create a reusable private staff audit event table.
  await knex.schema.createTable('staff_audit_events', (t) => { // Why: Keep export attribution separate from the inquiry records.
    t.increments('staff_audit_event_id'); // Why: Give each audit event a stable primary key.
    t.integer('staff_user_id').notNullable().references('staff_users.staff_user_id').onDelete('RESTRICT'); // Why: Preserve which staff account performed the action.
    t.string('action', 80).notNullable(); // Why: Name the recorded staff action in a concise searchable field.
    t.string('target_type', 80).notNullable(); // Why: Identify the record group affected by the action.
    t.string('target_key', 120); // Why: Allow future actions to point at one record without requiring it for exports.
    t.jsonb('details'); // Why: Store limited operational details such as export row count without storing contact data.
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now()); // Why: Preserve when staff performed the action.
    t.index(['staff_user_id', 'created_at']); // Why: Let administrators review one staff member's recent activity.
    t.index(['action', 'created_at']); // Why: Let administrators review recent exports and other action types.
  }); // Why: Finish creating the staff audit history.
  await knex.raw('ALTER TABLE staff_audit_events ENABLE ROW LEVEL SECURITY'); // Why: Keep audit data out of Supabase's public API.
}; // Why: Finish applying the audit schema.

exports.down = async (knex) => { // Why: Allow rollback before the migration is merged.
  await knex.schema.dropTableIfExists('staff_audit_events'); // Why: Remove only the audit table introduced here.
}; // Why: Finish the rollback.
