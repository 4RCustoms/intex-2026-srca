// Keep CRM record routes separate so status changes and private notes share the same access checks.
const express = require('express'); // Reuse the app's existing router and request parsing.
const db = require('../../db/knex'); // Read and write inquiry details through Knex parameters.
const form = require('../../services/inquiryForm'); // Reuse labels for inquiry types and support categories.
const { requireRole } = require('../../services/staffAuth'); // Require a staff role on every CRM action.
const router = express.Router(); // Mount these routes below the authenticated admin prefix.
const statuses = { new: 'New', contacted: 'Contacted', in_conversation: 'In conversation', partner_donor: 'Partner/Donor', closed: 'Closed' }; // Match the existing database enum and Trello wording.
const recordId = (value) => /^\d+$/u.test(value || '') && Number.isSafeInteger(Number(value)) ? Number(value) : null; // Reject malformed IDs before querying.
const filterValue = (value) => typeof value === 'string' ? value : ''; // Why: Ignore arrays and objects supplied through crafted query strings.

// Why: Apply the same validated filters to the staff list and admin export.
function inquiryQuery(filters, includeDetails = false) { // Why: Keep both CRM views consistent without interpolating request data into SQL.
  const query = db('inquiries as i').join('contacts as c', 'c.contact_id', 'i.contact_id').leftJoin('staff_users as s', 's.staff_user_id', 'i.owner_user_id'); // Why: Join only the current record, contact and owner tables.
  query.select(...(includeDetails ? ['i.inquiry_id', 'i.inquiry_type', 'i.status', 'i.created_at', 'i.message', 'i.giving_range', 'i.university_program', 'c.full_name', 'c.email', 'c.phone', 'c.organization', 'c.country', 'c.state_region', 's.full_name as owner_name'] : ['i.inquiry_id', 'i.inquiry_type', 'i.status', 'i.created_at', 'c.full_name', 'c.email', 'c.organization', 's.full_name as owner_name'])); // Why: Load message and extra contact fields only for an authorized export.
  if (filters.type) query.where('i.inquiry_type', filters.type); // Why: Restrict results to a known public form inquiry type.
  if (filters.status) query.where('i.status', filters.status); // Why: Reuse the existing database workflow states.
  if (filters.owner === 'unassigned') query.whereNull('i.owner_user_id'); // Why: Give unassigned inquiries an explicit filter choice.
  else if (filters.owner) query.where('i.owner_user_id', Number(filters.owner)); // Why: Bind a validated owner ID through Knex.
  if (filters.pillar) query.whereExists(function () { this.select(db.raw('1')).from('inquiry_pillars as ip').whereColumn('ip.inquiry_id', 'i.inquiry_id').andWhere('ip.pillar_id', Number(filters.pillar)); }); // Why: Match normalized pillar rows without duplicating inquiries.
  return query.orderBy('i.created_at', 'desc'); // Why: Keep the newest inquiry first for both list and export.
} // Why: Finish building a filtered, parameterized CRM query.

// Why: Quote each CSV field and neutralize values spreadsheet apps may treat as formulas.
function csvCell(value) { // Why: Keep exported contact text intact without executing it in spreadsheet software.
  const text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value); // Why: Normalize database values before CSV escaping.
  const safeText = /^[\t\r ]*[=+\-@]/u.test(text) ? `'${text}` : text; // Why: Prefix formula-like cells so opening the CSV cannot run their contents.
  return `"${safeText.replace(/"/gu, '""')}"`; // Why: Escape quotes and wrap every field so commas and newlines stay inside the cell.
} // Why: Finish one safe CSV cell.

// Why: Accept only known filter values before querying CRM records.
function validatedFilters(query) { // Why: Keep form selections and export filters predictable.
  const type = filterValue(query.type); // Why: Ignore non-scalar inquiry type parameters.
  const status = filterValue(query.status); // Why: Ignore non-scalar status parameters.
  const pillarValue = filterValue(query.pillar); // Why: Ignore non-scalar pillar identifiers.
  const ownerValue = filterValue(query.owner); // Why: Ignore non-scalar owner identifiers.
  return { type: Object.hasOwn(form.INQUIRY_TYPES, type) ? type : '', status: Object.hasOwn(statuses, status) ? status : '', pillar: /^\d+$/u.test(pillarValue) && Number.isSafeInteger(Number(pillarValue)) ? pillarValue : '', owner: ownerValue === 'unassigned' || (/^\d+$/u.test(ownerValue) && Number.isSafeInteger(Number(ownerValue))) ? ownerValue : '' }; // Why: Turn invalid parameters into empty filters rather than unsafe SQL.
} // Why: Finish normalizing the CRM filter form.

router.get('/', requireRole('viewer'), async (req, res, next) => { // Let every signed-in role view the inquiry list.
  try { // Keep query failures in the shared Express error handler.
    const filters = validatedFilters(req.query); // Why: Keep the selected filters consistent with accepted server-side values.
    const [inquiries, pillars, owners] = await Promise.all([ // Why: Load matching records and the filter choices in parallel.
      inquiryQuery(filters), // Why: Apply the selected criteria to the complete inquiry list.
      db('pillars').select('pillar_id', 'name').orderBy('sort_order'), // Why: Use the existing pillar records for the filter labels.
      db('staff_users').select('staff_user_id', 'full_name').orderBy('full_name'), // Why: Let staff filter records by their current or previous owner.
    ]); // Why: Finish the independent CRM list queries.
    res.render('admin/inquiries', { title: 'Inquiries | SRCA', description: 'Staff inquiry records.', noindex: true, inquiries, statuses, inquiryTypes: form.INQUIRY_TYPES, pillars, owners, filters }); // Why: Keep the chosen values visible after filtering.
  } catch (error) { // Preserve database diagnostics for the server log.
    next(error); // Keep internal query details out of the staff page.
  } // Finish loading the recent inquiry list.
}); // Finish registering the CRM list route.

// Why: Export the current filtered CRM records only for administrators and record each export.
router.get('/export.csv', requireRole('admin'), async (req, res, next) => { // Why: Restrict contact data export to the highest staff role.
  try { // Why: Build the file and audit event before sending a success response.
    const filters = validatedFilters(req.query); // Why: Apply only supported filter values to exported records.
    const rows = await inquiryQuery(filters, true); // Why: Reuse exactly the same criteria as the staff list.
    const inquiryIds = rows.map((row) => row.inquiry_id); // Why: Fetch normalized pillar and support labels only for exported inquiries.
    const [pillarRows, supportRows] = inquiryIds.length ? await Promise.all([ // Why: Avoid extra queries when the filtered export has no records.
      db('inquiry_pillars as ip').join('pillars as p', 'p.pillar_id', 'ip.pillar_id').whereIn('ip.inquiry_id', inquiryIds).select('ip.inquiry_id', 'p.name').orderBy('p.sort_order'), // Why: Include the work areas attached to each inquiry.
      db('inquiry_support_types').whereIn('inquiry_id', inquiryIds).select('inquiry_id', 'support_type'), // Why: Include the support choices already stored for each inquiry.
    ]) : [[], []]; // Why: Keep empty exports valid without querying with an empty ID list.
    const pillarsByInquiry = new Map(); // Why: Group normalized pillar labels into one CSV cell per inquiry.
    pillarRows.forEach((row) => pillarsByInquiry.set(row.inquiry_id, [...(pillarsByInquiry.get(row.inquiry_id) || []), row.name])); // Why: Preserve each inquiry's selected work areas.
    const supportByInquiry = new Map(); // Why: Group normalized support types into one CSV cell per inquiry.
    supportRows.forEach((row) => supportByInquiry.set(row.inquiry_id, [...(supportByInquiry.get(row.inquiry_id) || []), form.SUPPORT_TYPES[row.support_type] || row.support_type])); // Why: Use the public form labels in the spreadsheet.
    const columns = ['inquiry_id', 'created_at', 'inquiry_type', 'status', 'full_name', 'email', 'phone', 'organization', 'country', 'state_region', 'owner_name', 'giving_range', 'university_program', 'pillar_names', 'support_types', 'message']; // Why: Export inquiry details and the normalized answers staff need to follow up.
    const headings = ['Inquiry ID', 'Created at', 'Type', 'Status', 'Contact name', 'Email', 'Phone', 'Organization', 'Country', 'Region', 'Owner', 'Giving range', 'University program', 'Pillars', 'Support types', 'Message']; // Why: Use clear column names for staff who open the CSV.
    const lines = [headings.map(csvCell).join(','), ...rows.map((row) => columns.map((column) => csvCell(column === 'pillar_names' ? (pillarsByInquiry.get(row.inquiry_id) || []).join('; ') : column === 'support_types' ? (supportByInquiry.get(row.inquiry_id) || []).join('; ') : row[column])).join(','))]; // Why: Escape every value before joining it into a CSV row.
    await db('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_csv_export', target_type: 'inquiries', details: { row_count: rows.length } }); // Why: Attribute the export without copying contact information into the audit log.
    res.set('Cache-Control', 'no-store'); // Why: Keep exported contact data out of shared browser and proxy caches.
    res.set('Content-Type', 'text/csv; charset=utf-8').attachment('srca-inquiries.csv').send(`\uFEFF${lines.join('\r\n')}`); // Why: Return spreadsheet-friendly UTF-8 without caching the CRM data.
  } catch (error) { // Why: Do not report an export if the query or audit write failed.
    next(error); // Why: Keep failures in the shared error path and avoid an unlogged download.
  } // Why: Finish the admin-only export route.
}); // Why: Finish registering the CSV export.
router.get('/:id', requireRole('viewer'), async (req, res, next) => { // Let staff view one inquiry and its related CRM details.
  const inquiryId = recordId(req.params.id); // Parse the route ID once before using it in parameterized queries.
  if (!inquiryId) return res.status(404).render('public/message', { title: 'Inquiry not found', description: 'This inquiry does not exist.', noindex: true, heading: 'Inquiry not found', body: 'Return to the inquiry list and choose a record.' }); // Treat malformed IDs like missing records.
  try { // Load related details together for one complete record view.
    const inquiry = await db('inquiries as i').join('contacts as c', 'c.contact_id', 'i.contact_id').leftJoin('staff_users as s', 's.staff_user_id', 'i.owner_user_id').where('i.inquiry_id', inquiryId).select('i.*', 'c.full_name as contact_name', 'c.email as contact_email', 'c.phone as contact_phone', 'c.organization as contact_organization', 'c.country', 'c.state_region', 's.full_name as owner_name').first(); // Keep the submitter's original contact distinct from added contacts.
    if (!inquiry) return res.status(404).render('public/message', { title: 'Inquiry not found', description: 'This inquiry does not exist.', noindex: true, heading: 'Inquiry not found', body: 'Return to the inquiry list and choose a record.' }); // Avoid exposing a database not-found error.
    const [owners, notes, additionalContacts, pillars, supportTypes] = await Promise.all([ // Fetch all details required by the record screen in parallel.
      db('staff_users').where({ is_active: true }).select('staff_user_id', 'full_name').orderBy('full_name'), // Offer only active accounts for new assignments.
      db('inquiry_notes as n').join('staff_users as s', 's.staff_user_id', 'n.author_user_id').where('n.inquiry_id', inquiryId).select('n.body', 'n.created_at', 's.full_name as author_name').orderBy('n.created_at', 'desc'), // Attribute every private note to its staff author.
      db('inquiry_additional_contacts').where({ inquiry_id: inquiryId }).orderBy('created_at', 'desc'), // Keep supplemental contacts scoped to this inquiry.
      db('inquiry_pillars as ip').join('pillars as p', 'p.pillar_id', 'ip.pillar_id').where('ip.inquiry_id', inquiryId).select('p.name').orderBy('p.sort_order'), // Show the existing multi-select area answers.
      db('inquiry_support_types').where({ inquiry_id: inquiryId }).select('support_type'), // Show the existing support answers without duplicating schema labels.
    ]); // Finish the related record lookups.
    res.render('admin/inquiry', { title: `Inquiry ${inquiryId} | SRCA`, description: 'Inquiry details and staff follow-up.', noindex: true, inquiry, owners, notes, additionalContacts, pillars, supportTypes: supportTypes.map((row) => form.SUPPORT_TYPES[row.support_type] || row.support_type), statuses, inquiryTypes: form.INQUIRY_TYPES, saved: req.query.saved === '1', error: req.query.error === '1' }); // Pass only the safe display data to the template.
  } catch (error) { // Route database errors through the app's standard handler.
    next(error); // Avoid rendering partial inquiry details after a failed lookup.
  } // Finish loading the requested inquiry record.
}); // Finish registering the protected inquiry detail route.
router.post('/:id', requireRole('editor'), async (req, res, next) => { // Require editor or admin for owner and status changes.
  const inquiryId = recordId(req.params.id); // Validate the target record before mutating it.
  const status = typeof req.body.status === 'string' ? req.body.status : ''; // Accept only the scalar status field from the form.
  const ownerValue = typeof req.body.owner_user_id === 'string' ? req.body.owner_user_id : ''; // Treat an empty owner as an explicit unassignment.
  if (!inquiryId || !Object.hasOwn(statuses, status) || (ownerValue && !/^\d+$/u.test(ownerValue))) return res.redirect('/admin/inquiries?error=1'); // Reject invalid status or owner values before database writes.
  try { // Validate the selected staff user and update the inquiry together.
    const ownerId = ownerValue ? Number(ownerValue) : null; // Convert only a validated owner ID into a number.
    if (ownerId !== null && !Number.isSafeInteger(ownerId)) return res.redirect(`/admin/inquiries/${inquiryId}?error=1`); // Reject IDs that exceed safe integer precision.
    if (ownerId !== null && !(await db('staff_users').where({ staff_user_id: ownerId, is_active: true }).first('staff_user_id'))) return res.redirect(`/admin/inquiries/${inquiryId}?error=1`); // Do not assign records to inactive or missing staff.
    const updated = await db.transaction(async (trx) => { // Why: Keep the record change and its staff audit event atomic.
      const count = await trx('inquiries').where({ inquiry_id: inquiryId }).update({ status, owner_user_id: ownerId }); // Why: Change only fields described by the CRM task.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_inquiry_updated', target_type: 'inquiry', target_key: String(inquiryId), details: { status, owner_user_id: ownerId } }); // Why: Record status and assignment changes without storing inquiry message text.
      return count; // Why: Preserve the existing not-found response when no inquiry was updated.
    }); // Why: Commit both the update and audit row together.
    return res.redirect(updated ? `/admin/inquiries/${inquiryId}?saved=1` : '/admin/inquiries?error=1'); // Return to the record with a plain success or error state.
  } catch (error) { // Keep database errors out of user-controlled responses.
    next(error); // Let the shared error handler record the failure.
  } // Finish updating inquiry status and ownership.
}); // Finish registering the editor-only status and owner action.
router.post('/:id/notes', requireRole('editor'), async (req, res, next) => { // Allow editors to add private internal notes.
  const inquiryId = recordId(req.params.id); // Validate the inquiry key before insertion.
  const body = typeof req.body.body === 'string' ? req.body.body.trim() : ''; // Reject non-text form values without coercion.
  if (!inquiryId || !body || body.length > 4000) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Require a short non-empty note.
  try { // Keep the author ID tied to the authenticated session, never the submitted form.
    await db.transaction(async (trx) => { // Why: Do not leave a saved note without its staff audit event.
      await trx('inquiry_notes').insert({ inquiry_id: inquiryId, author_user_id: req.staffUser.staff_user_id, body }); // Why: Store the note privately with the signed-in staff member as author.
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_note_added', target_type: 'inquiry', target_key: String(inquiryId) }); // Why: Log the note action without duplicating private note content.
    }); // Why: Commit the note and its attribution together.
    return res.redirect(`/admin/inquiries/${inquiryId}?saved=1`); // Return to the same inquiry after saving.
  } catch (error) { // Preserve database failures for normal server handling.
    next(error); // Do not report a saved note when the insert failed.
  } // Finish saving one internal note.
}); // Finish registering the editor-only private note action.
router.post('/:id/contacts', requireRole('editor'), async (req, res, next) => { // Allow editors to attach another person to an inquiry.
  const inquiryId = recordId(req.params.id); // Validate the target inquiry before reading contact fields.
  const value = (key, max) => typeof req.body[key] === 'string' ? req.body[key].trim().slice(0, max) : ''; // Bound every optional contact field before storage.
  const contact = { full_name: value('full_name', 120), email: value('email', 254).toLowerCase(), phone: value('phone', 40), organization: value('organization', 160), contact_role: value('contact_role', 120) }; // Keep additional contact data limited to the form fields.
  if (!inquiryId || !contact.full_name || (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(contact.email))) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Require a name and validate any optional email.
  try { // Verify the parent inquiry exists before attaching an additional person.
    if (!(await db('inquiries').where({ inquiry_id: inquiryId }).first('inquiry_id'))) return res.redirect('/admin/inquiries?error=1'); // Avoid orphan contact rows if the record was removed.
    await db.transaction(async (trx) => { // Why: Keep added contact changes aligned with their audit record.
      await trx('inquiry_additional_contacts').insert({ inquiry_id: inquiryId, full_name: contact.full_name, email: contact.email || null, phone: contact.phone || null, organization: contact.organization || null, contact_role: contact.contact_role || null }); // Why: Save only the additional contact and its inquiry link.
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_contact_added', target_type: 'inquiry', target_key: String(inquiryId) }); // Why: Record that staff added a contact without copying its personal data into the log.
    }); // Why: Commit the contact and its attribution together.
    return res.redirect(`/admin/inquiries/${inquiryId}?saved=1`); // Return to the record so staff can confirm the new contact.
  } catch (error) { // Preserve errors for the common Express handler.
    next(error); // Avoid exposing the submitted contact data in an error page.
  } // Finish attaching one additional contact.
}); // Finish registering the editor-only additional contact action.
module.exports = router; // Export the feature router for the admin route tree.
