// Add only the CRM record fields and related history requested for inquiry details.
exports.up = async (knex) => { // Keep the changes in a separately reversible migration.
  await knex.schema.alterTable('inquiries', (table) => { // Extend the inquiry row instead of copying its existing status.
    table.integer('owner_user_id').references('staff_users.staff_user_id').onDelete('SET NULL'); // Keep the assignment valid if a staff account is removed.
  }); // Finish adding the optional staff owner.
  await knex.schema.createTable('inquiry_notes', (table) => { // Store staff-only notes as separate dated entries.
    table.increments('inquiry_note_id').primary(); // Give each note a stable key for future auditing.
    table.integer('inquiry_id').notNullable().references('inquiries.inquiry_id').onDelete('CASCADE').index(); // Remove notes when their inquiry is removed and filter them by record.
    table.integer('author_user_id').notNullable().references('staff_users.staff_user_id').onDelete('RESTRICT'); // Preserve attribution to the staff member who wrote the note.
    table.text('body').notNullable(); // Keep private notes separate from messages sent by public contacts.
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now()); // Show notes in the order staff added them.
  }); // Finish creating private inquiry notes.
  await knex.schema.createTable('inquiry_additional_contacts', (table) => { // Keep other people attached to one inquiry without overwriting the submitter.
    table.increments('additional_contact_id').primary(); // Give every extra contact its own stable key.
    table.integer('inquiry_id').notNullable().references('inquiries.inquiry_id').onDelete('CASCADE').index(); // Keep the contact attached to one inquiry record.
    table.string('full_name', 120).notNullable(); // Record only the name needed to identify an additional contact.
    table.string('email', 254); // Allow an email when staff has it, without requiring one.
    table.string('phone', 40); // Allow a phone number when staff has it, without requiring one.
    table.string('organization', 160); // Preserve the additional contact's organization when supplied.
    table.string('contact_role', 120); // Distinguish an additional person's role without changing the submitter.
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now()); // Keep a stable order for the added contact list.
  }); // Finish creating additional inquiry contacts.
  await knex.raw('ALTER TABLE inquiry_notes ENABLE ROW LEVEL SECURITY'); // Keep staff notes out of Supabase's public data API.
  await knex.raw('ALTER TABLE inquiry_additional_contacts ENABLE ROW LEVEL SECURITY'); // Keep staff-added contact details private from the public API.
}; // Finish applying the CRM record-details schema.
exports.down = async (knex) => { // Reverse only the tables and field owned by this migration.
  await knex.schema.dropTableIfExists('inquiry_additional_contacts'); // Remove extra contacts before removing the inquiry owner field.
  await knex.schema.dropTableIfExists('inquiry_notes'); // Remove private notes created by this migration.
  await knex.schema.alterTable('inquiries', (table) => { // Leave existing inquiry data and statuses untouched.
    table.dropColumn('owner_user_id'); // Remove only this migration's optional staff assignment.
  }); // Finish rolling back the inquiry owner field.
}; // Finish rolling back CRM record details.
