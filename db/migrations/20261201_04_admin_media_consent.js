// Why: Keep each consent or withdrawal as history so staff can show what changed and when.
exports.up = async (knex) => { // Why: Add one table for consent events tied to catalog photos or field stories.
  await knex.schema.createTable('media_consent_events', (t) => { // Why: Store the evidence needed before public media can be shown.
    t.increments('media_consent_event_id'); // Why: Give every decision a stable chronological primary key.
    t.enu('target_type', ['photo', 'story']).notNullable(); // Why: Keep the two supported public media types explicit.
    t.string('target_key', 120).notNullable(); // Why: Use the catalog key for photos and field entry UUID for stories.
    t.enu('event_type', ['consent', 'withdrawal']).notNullable(); // Why: Let the newest event determine whether an item may be shown.
    t.string('consent_given_by', 120); // Why: Identify the person who gave permission without inventing it.
    t.date('consent_recorded_at'); // Why: Record the date staff documented permission.
    t.boolean('includes_children').notNullable().defaultTo(false); // Why: Require extra evidence when a photo or story includes a child.
    t.string('guardian_name', 120); // Why: Identify the guardian when child consent applies.
    t.date('guardian_consent_recorded_at'); // Why: Record when the guardian's permission was documented.
    t.integer('changed_by').notNullable().references('staff_users.staff_user_id'); // Why: Attribute every decision to an authenticated staff account.
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now()); // Why: Preserve when the application recorded each event.
    t.index(['target_type', 'target_key', 'media_consent_event_id']); // Why: Find the newest decision for one public item efficiently.
  }); // Why: Finish creating the private consent history table.
  await knex.raw('ALTER TABLE media_consent_events ENABLE ROW LEVEL SECURITY'); // Why: Block Supabase public API reads while the app uses its database owner connection.
}; // Why: Finish the forward schema change.

exports.down = async (knex) => { // Why: Allow this feature migration to be rolled back before it is merged.
  await knex.schema.dropTableIfExists('media_consent_events'); // Why: Remove only the table introduced by this migration.
}; // Why: Finish the rollback.
