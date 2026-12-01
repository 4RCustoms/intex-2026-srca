// Why: Preserve CRM rows when staff archive them and retain who archived each row.
exports.up = async (knex) => { // Why: Add reversible archive metadata to the CRM records that staff can remove from active views.
  for (const tableName of ['inquiries', 'inquiry_notes', 'inquiry_additional_contacts']) { // Why: Keep original contact and staff history available while archiving the inquiry workspace.
    await knex.schema.alterTable(tableName, (table) => { // Why: Extend existing CRM tables without replacing submitted data.
      table.timestamp('archived_at'); // Why: Use a nullable timestamp to distinguish active records from archived records.
      table.integer('archived_by_user_id').references('staff_users.staff_user_id').onDelete('SET NULL'); // Why: Retain staff attribution when the account exists without blocking account cleanup.
      table.index('archived_at'); // Why: Keep active and archived list filters efficient as the CRM grows.
    }); // Why: Finish adding archive metadata to one existing CRM table.
  } // Why: Finish applying the same reversible archive model to each removable CRM row.
}; // Why: Finish the archive migration.

// Why: Let a pre-merge rollback remove only the archive fields added above.
exports.down = async (knex) => { // Why: Reverse this migration without dropping any inquiry or staff data.
  for (const tableName of ['inquiry_additional_contacts', 'inquiry_notes', 'inquiries']) { // Why: Remove child metadata before the parent metadata for a clear rollback order.
    await knex.schema.alterTable(tableName, (table) => { // Why: Keep rollback limited to the columns and indexes owned by this migration.
      table.dropIndex('archived_at'); // Why: Remove the lookup index before dropping its source column.
      table.dropColumn('archived_by_user_id'); // Why: Remove only this migration's optional staff attribution.
      table.dropColumn('archived_at'); // Why: Restore the prior table shape without deleting records.
    }); // Why: Finish rolling back archive metadata from one table.
  } // Why: Finish reversing every table changed by this migration.
}; // Why: Finish the archive rollback.
