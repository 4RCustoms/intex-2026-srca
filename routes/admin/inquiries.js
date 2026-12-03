// Keep CRM record routes separate so status changes and private notes share the same access checks.
const express = require('express'); // Reuse the app's existing router and request parsing.
const db = require('../../db/knex'); // Read and write inquiry details through Knex parameters.
const form = require('../../services/inquiryForm'); // Reuse labels for inquiry types and support categories.
const { requireRole } = require('../../services/staffAuth'); // Require a staff role on every CRM action.
// Why two checks: routes/admin/workspaces.js runs first and reads services/adminNav.js, where changing an
// inquiry is set to admin. requireRole('editor') below is the floor if that setting is ever lowered.
const viewAudit = require('../../services/viewAudit'); // Record who opened which record.
const reauth = require('../../services/reauth'); // Why: Ask for the password again before the CSV export.
const { sendOwnerNotice, deliver, ready: emailReady } = require('../../services/email');
const replyDraft = require('../../services/replyDraft'); // Why: AI first drafts that staff edit before sending. // Why: Email a newly assigned owner.
const { overdueIds, isOverdue, dueDate } = require('../../services/responseDeadline'); // No reply after five business days.
const router = express.Router(); // Mount these routes below the authenticated admin prefix.
const statuses = { new: 'New', contacted: 'Contacted', in_conversation: 'In conversation', partner_donor: 'Partner/Donor', closed: 'Closed' }; // Match the existing database enum and Trello wording.
const auditLabels = { crm_inquiry_updated: 'Inquiry updated', crm_contact_updated: 'Main contact updated', crm_inquiry_archived: 'Inquiry archived', crm_inquiry_restored: 'Inquiry restored', crm_reply_sent: 'Reply emailed', crm_reply_drafted: 'AI draft made', crm_note_added: 'Staff note added', crm_note_updated: 'Staff note updated', crm_note_archived: 'Staff note archived', crm_note_restored: 'Staff note restored', crm_contact_added: 'Additional contact added', crm_additional_contact_updated: 'Additional contact updated', crm_additional_contact_archived: 'Additional contact archived', crm_additional_contact_restored: 'Additional contact restored' }; // Why: Show clear staff-facing labels for recorded CRM actions.
const recordId = (value) => /^\d+$/u.test(value || '') && Number.isSafeInteger(Number(value)) ? Number(value) : null; // Reject malformed IDs before querying.
const filterValue = (value) => typeof value === 'string' ? value : ''; // Why: Ignore arrays and objects supplied through crafted query strings.
const hasActiveInquiry = async (trx, inquiryId) => Boolean(await trx('inquiries').where({ inquiry_id: inquiryId }).whereNull('archived_at').first('inquiry_id')); // Why: Keep child edits unavailable while their inquiry is archived.

// Why: Apply the same validated filters to the staff list and admin export.
function inquiryQuery(filters, includeDetails = false) { // Why: Keep both CRM views consistent without interpolating request data into SQL.
  const query = db('inquiries as i').join('contacts as c', 'c.contact_id', 'i.contact_id').leftJoin('staff_users as s', 's.staff_user_id', 'i.owner_user_id'); // Why: Join only the current record, contact and owner tables.
  if (filters.archived) query.whereNotNull('i.archived_at'); // Why: Show archived inquiries only when staff explicitly opens the archive.
  else query.whereNull('i.archived_at'); // Why: Keep archived inquiries out of normal staff work queues.
  if (filters.overdueIds) query.whereIn('i.inquiry_id', filters.overdueIds); // Only the inquiries past their five-business-day reply date.
  query.select(...(includeDetails ? ['i.inquiry_id', 'i.inquiry_type', 'i.status', 'i.created_at', 'i.message', 'i.giving_range', 'i.university_program', 'c.full_name', 'c.email', 'c.phone', 'c.organization', 'c.country', 'c.state_region', 's.full_name as owner_name'] : ['i.inquiry_id', 'i.inquiry_type', 'i.status', 'i.created_at', 'i.message', 'c.full_name', 'c.email', 'c.organization', 's.full_name as owner_name'])); // Why: Load message and extra contact fields only for an authorized export.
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
    filters.archived = req.query.archived === '1'; // Why: Require an explicit archive view so old records do not crowd active work.
    filters.overdue = req.query.overdue === '1'; // The "no reply after 5 business days" filter.
    if (filters.overdue) filters.overdueIds = await overdueIds(); // The rule lives in services/responseDeadline.js.
    const [inquiries, pillars, owners] = await Promise.all([ // Why: Load matching records and the filter choices in parallel.
      inquiryQuery(filters), // Why: Apply the selected criteria to the complete inquiry list.
      db('pillars').select('pillar_id', 'name').orderBy('sort_order'), // Why: Use the existing pillar records for the filter labels.
      // Why: The filter lists active admins plus anyone who still owns an inquiry, so work left with a past owner can be found.
      db('staff_users').where((q) => q.where({ role: 'admin', is_active: true }).orWhereIn('staff_user_id', db('inquiries').whereNotNull('owner_user_id').select('owner_user_id'))).select('staff_user_id', 'full_name').orderBy('full_name'),
    ]); // Why: Finish the independent CRM list queries.
    inquiries.forEach((row) => { row.overdue = !filters.archived && isOverdue(row); }); // Flag unanswered inquiries past their reply date.
    res.render('admin/inquiries', { title: 'Inquiries | SR&C', description: 'Staff inquiry records.', noindex: true, inquiries, statuses, inquiryTypes: form.INQUIRY_TYPES, pillars, owners, filters }); // Why: Keep the chosen values visible after filtering.
  } catch (error) { // Preserve database diagnostics for the server log.
    next(error); // Keep internal query details out of the staff page.
  } // Finish loading the recent inquiry list.
}); // Finish registering the CRM list route.

// Why: Export the current filtered CRM records only for administrators and record each export.
router.get('/export.csv', requireRole('admin'), reauth.requireRecentPassword, async (req, res, next) => { // Why: Restrict contact data export to the highest staff role.
  try { // Why: Build the file and audit event before sending a success response.
    const filters = validatedFilters(req.query); // Why: Apply only supported filter values to exported records.
    if (req.query.overdue === '1') filters.overdueIds = await overdueIds(); // Export exactly what the filtered list shows.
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
    const [owners, notes, additionalContacts, pillars, supportTypes, allPillars] = await Promise.all([ // Fetch all details required by the record screen in parallel.
      db('staff_users').where({ is_active: true, role: 'admin' }).select('staff_user_id', 'full_name').orderBy('full_name'), // Why: Only admins can open Inquiries, so only an active admin can be given one.
      db('inquiry_notes as n').join('staff_users as s', 's.staff_user_id', 'n.author_user_id').where('n.inquiry_id', inquiryId).select('n.inquiry_note_id', 'n.body', 'n.created_at', 'n.archived_at', 's.full_name as author_name').orderBy('n.created_at', 'desc'), // Keep note authors and archive state visible for full recovery.
      db('inquiry_additional_contacts').where({ inquiry_id: inquiryId }).orderBy('created_at', 'desc'), // Keep supplemental contacts scoped to this inquiry.
      db('inquiry_pillars as ip').join('pillars as p', 'p.pillar_id', 'ip.pillar_id').where('ip.inquiry_id', inquiryId).select('p.name').orderBy('p.sort_order'), // Show the existing multi-select area answers.
      db('inquiry_support_types').where({ inquiry_id: inquiryId }).select('support_type'), // Show the existing support answers without duplicating schema labels.
      db('pillars').select('pillar_id', 'name').orderBy('sort_order'), // Offer the same valid work-area choices used by the public inquiry form.
    ]); // Finish the related record lookups.
    const selectedPillarIds = (await db('inquiry_pillars').where({ inquiry_id: inquiryId }).pluck('pillar_id')).map(Number); // Why: Preserve selected normalized answers in the edit form.
    const auditEvents = await db('staff_audit_events as a').join('staff_users as s', 's.staff_user_id', 'a.staff_user_id').where((query) => { // Why: Limit the history to this inquiry and its linked contacts and child records.
      query.where({ 'a.target_type': 'inquiry', 'a.target_key': String(inquiryId) }).orWhere({ 'a.target_type': 'contact', 'a.target_key': String(inquiry.contact_id) }); // Why: Include record changes and edits to its shared main contact.
      if (notes.length) query.orWhere((child) => child.where('a.target_type', 'inquiry_note').whereIn('a.target_key', notes.map((note) => String(note.inquiry_note_id)))); // Why: Include changes to notes still attached to this inquiry.
      if (additionalContacts.length) query.orWhere((child) => child.where('a.target_type', 'inquiry_additional_contact').whereIn('a.target_key', additionalContacts.map((contact) => String(contact.additional_contact_id)))); // Why: Include changes to additional contacts still attached here.
    }).whereNotIn('a.action', Object.values(viewAudit.ACTIONS)).select('a.action', 'a.created_at', 's.full_name as staff_name').orderBy('a.created_at', 'desc').limit(100); // Why: Views are listed separately, for admins only.
    // Why: Every open of an inquiry is recorded, because the page shows a person's contact details.
    await viewAudit.record(req.staffUser, 'inquiry', inquiryId);
    const recentViews = req.staffUser.role === 'admin' ? await viewAudit.recent('inquiry', inquiryId) : []; // Why: Keep the detail timeline readable and bounded for large records.
    const viewCount = req.staffUser.role === 'admin' ? Number((await db('staff_audit_events').where({ action: viewAudit.ACTIONS.inquiry, target_type: 'inquiry', target_key: String(inquiryId) }).count({ n: '*' }).first()).n) : 0;
    // Note 1: the reply box opens with the saved AI draft, or the page asks for one in the background (public/js/admin-inquiry.js).
    // Why: Only a role that may send a reply gets a draft, and only when drafts are switched on.
    const canDraft = ['editor', 'admin'].includes(req.staffUser.role) && replyDraft.available();
    const wantsDraft = canDraft && await replyDraft.wantsFirstDraft(inquiry);
    const savedDraft = wantsDraft ? await replyDraft.latest(inquiryId) : null;
    // Note 3: one Activity list, newest first. Note and reply audit rows are left out because the note itself is listed.
    const usedDrafts = notes.length ? new Set((await db('inquiry_reply_drafts').whereIn('used_in_note_id', notes.map((note) => note.inquiry_note_id)).pluck('used_in_note_id')).map(Number)) : new Set();
    const activity = [
      // A sent reply is saved as a note that starts with these words (the reply route below), which is how the list tells a reply from a note.
      ...notes.map((note) => ({ type: note.body.startsWith('Emailed a reply to ') ? 'reply' : 'note', at: note.created_at, note, fromDraft: usedDrafts.has(Number(note.inquiry_note_id)) })),
      ...auditEvents.filter((event) => !['crm_note_added', 'crm_reply_sent'].includes(event.action)).map((event) => ({ type: event.action === 'crm_reply_drafted' ? 'draft' : 'change', at: event.created_at, event })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at));
    // Why: Masked copies only for display; the IDs used above are unchanged.
    const shownInquiry = inquiry; // Viewers see contact details in full here (team decision, 3 Dec 2026).
    const shownContacts = additionalContacts;
    res.render('admin/inquiry', { recentViews, viewCount, activity, savedDraft, wantsDraft, replyBlocked: !inquiry.owner_user_id || inquiry.status === 'new', overdue: isOverdue(inquiry), dueOn: dueDate(inquiry.created_at), title: `Inquiry ${inquiryId} | SR&C`, description: 'Inquiry details and staff follow-up.', noindex: true, inquiry: shownInquiry, owners, notes, additionalContacts: shownContacts, pillars, allPillars, selectedPillarIds, selectedSupportTypes: supportTypes.map((row) => row.support_type), supportTypes: supportTypes.map((row) => form.SUPPORT_TYPES[row.support_type] || row.support_type), statuses, inquiryTypes: form.INQUIRY_TYPES, auditEvents, auditLabels, form, saved: req.query.saved === '1', error: req.query.error === '1', aiReady: replyDraft.available(), emailOff: process.env.NODE_ENV === 'production' && !emailReady() }); // aiReady and emailOff: the reply box on this page says so when AI drafts or email are off. // Why: Share only the safe labels and records needed by this staff view.
  } catch (error) { // Route database errors through the app's standard handler.
    next(error); // Avoid rendering partial inquiry details after a failed lookup.
  } // Finish loading the requested inquiry record.
}); // Finish registering the protected inquiry detail route.
router.post('/:id', requireRole('editor'), async (req, res, next) => { // Require editor or admin for owner and status changes.
  const inquiryId = recordId(req.params.id); // Validate the target record before mutating it.
  // Why: The "Status and owner" box on the inquiry page saves only those two fields (it sends only=status),
  // so changing a status never re-saves the person's message or their answers.
  const statusOnly = req.body.only === 'status';
  const inquiryType = typeof req.body.inquiry_type === 'string' ? req.body.inquiry_type : ''; // Why: Limit staff edits to the inquiry types already accepted by the public form.
  const status = typeof req.body.status === 'string' ? req.body.status : ''; // Accept only the scalar status field from the form.
  const ownerValue = typeof req.body.owner_user_id === 'string' ? req.body.owner_user_id : ''; // Treat an empty owner as an explicit unassignment.
  const message = typeof req.body.message === 'string' ? req.body.message.trim() : ''; // Why: Validate the editable inquiry message as plain text.
  const givingRange = typeof req.body.giving_range === 'string' ? req.body.giving_range : ''; // Why: Keep optional donor context within the existing string field.
  const universityProgram = typeof req.body.university_program === 'string' ? req.body.university_program.trim() : ''; // Why: Keep optional school context within the existing field limit.
  const pillarValues = req.body.pillars === undefined ? [] : [].concat(req.body.pillars); // Why: Normalize one or many checkbox values before validation.
  const supportValues = req.body.support_types === undefined ? [] : [].concat(req.body.support_types); // Why: Normalize one or many checkbox values before validation.
  const pillarIds = [...new Set(pillarValues.filter((value) => typeof value === 'string' && /^\d+$/u.test(value)).map(Number).filter(Number.isSafeInteger))]; // Why: Deduplicate safe numeric pillar keys from the submitted form.
  const supportTypes = [...new Set(supportValues.filter((value) => typeof value === 'string' && Object.hasOwn(form.SUPPORT_TYPES, value)))]; // Why: Keep only values already supported by the public inquiry form.
  // The status box sends only two fields, so it has its own shorter check. The full form is checked on the next line.
  if (statusOnly && (!inquiryId || !Object.hasOwn(statuses, status) || (ownerValue && !/^\d+$/u.test(ownerValue)))) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1');
  if (!statusOnly && (!inquiryId || !Object.hasOwn(form.INQUIRY_TYPES, inquiryType) || !Object.hasOwn(statuses, status) || (ownerValue && !/^\d+$/u.test(ownerValue)) || (givingRange && !form.GIVING_RANGES.includes(givingRange)) || !message || message.length > 4000 || givingRange.length > 40 || universityProgram.length > 160 || pillarIds.length !== pillarValues.length || supportTypes.length !== supportValues.length)) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Why: Reject malformed, empty or unsupported edits before any database write.
  try { // Validate the selected staff user and update the inquiry together.
    const ownerId = ownerValue ? Number(ownerValue) : null; // Convert only a validated owner ID into a number.
    if (ownerId !== null && !Number.isSafeInteger(ownerId)) return res.redirect(`/admin/inquiries/${inquiryId}?error=1`); // Reject IDs that exceed safe integer precision.
    // Why: A new owner must be an active admin. An owner who is already on the inquiry stays valid, so a
    // record left with someone who is no longer an admin still saves when its other fields change.
    const currentOwner = (await db('inquiries').where({ inquiry_id: inquiryId }).first('owner_user_id'))?.owner_user_id ?? null;
    if (ownerId !== null && ownerId !== currentOwner && !(await db('staff_users').where({ staff_user_id: ownerId, is_active: true, role: 'admin' }).first('staff_user_id'))) return res.redirect(`/admin/inquiries/${inquiryId}?error=1`);
    const validPillars = statusOnly ? [] : await db('pillars').whereIn('pillar_id', pillarIds).pluck('pillar_id'); // Why: Confirm every selected area exists before replacing normalized answers.
    if (!statusOnly && validPillars.length !== pillarIds.length) return res.redirect(`/admin/inquiries/${inquiryId}?error=1`); // Why: Reject IDs that were removed or forged after the form loaded.
    let previousOwner = null; // Why: Only a real change of owner should send a notice.
    const updated = await db.transaction(async (trx) => { // Why: Keep the record change and its staff audit event atomic.
      previousOwner = (await trx('inquiries').where({ inquiry_id: inquiryId }).first('owner_user_id'))?.owner_user_id ?? null; // Why: Read the owner before this edit replaces it.
      const count = await trx('inquiries').where({ inquiry_id: inquiryId }).whereNull('archived_at').update(statusOnly ? { status, owner_user_id: ownerId } : { inquiry_type: inquiryType, status, owner_user_id: ownerId, message, giving_range: givingRange || null, university_program: universityProgram || null }); // Why: Update the editable inquiry fields and retain optional answers as null when cleared.
      if (!count) return 0; // Why: Do not alter related answers when the inquiry is missing or archived.
      if (statusOnly) { // Why: The answers were not sent, so they are left as they are.
        await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_inquiry_updated', target_type: 'inquiry', target_key: String(inquiryId), details: { status, owner_user_id: ownerId } });
        return count;
      }
      await trx('inquiry_pillars').where({ inquiry_id: inquiryId }).del(); // Why: Replace the normalized work-area answers inside the same transaction.
      if (pillarIds.length) await trx('inquiry_pillars').insert(pillarIds.map((pillarId) => ({ inquiry_id: inquiryId, pillar_id: pillarId }))); // Why: Save only validated area IDs for this inquiry.
      await trx('inquiry_support_types').where({ inquiry_id: inquiryId }).del(); // Why: Replace the normalized support answers without duplicating old selections.
      if (supportTypes.length) await trx('inquiry_support_types').insert(supportTypes.map((supportType) => ({ inquiry_id: inquiryId, support_type: supportType }))); // Why: Save only supported form values for this inquiry.
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_inquiry_updated', target_type: 'inquiry', target_key: String(inquiryId), details: { status, owner_user_id: ownerId, pillar_count: pillarIds.length, support_type_count: supportTypes.length } }); // Why: Record the edit scope without copying contact data or private message text into logs.
      return count; // Why: Preserve the existing not-found response when no inquiry was updated.
    }); // Why: Commit both the update and audit row together.
    if (updated && ownerId !== null && ownerId !== previousOwner && ownerId !== req.staffUser.staff_user_id) { // Why: Tell a newly assigned colleague; skip self-assignment.
      const owner = await db('staff_users').where({ staff_user_id: ownerId }).first('email', 'full_name'); // Why: Read the address only for the notice.
      if (owner) await sendOwnerNotice(owner, { inquiry_id: inquiryId }, req.staffUser.full_name); // Why: The notice never throws, so the save stands.
    }
    return res.redirect(updated ? `/admin/inquiries/${inquiryId}?saved=1` : '/admin/inquiries?error=1'); // Return to the record with a plain success or error state.
  } catch (error) { // Keep database errors out of user-controlled responses.
    next(error); // Let the shared error handler record the failure.
  } // Finish updating inquiry status and ownership.
}); // Finish registering the editor-only status and owner action.

// Reply to the person who wrote. Staff always read and send the text themselves.
// Note 2: nothing is sent until the saved inquiry has an owner and a status other than New.
const replyBlocked = (inquiry) => !inquiry.owner_user_id || inquiry.status === 'new';
const BLOCKED_MESSAGE = 'Assign an owner and set a status first, then send your reply.';
const draftIdFrom = (value) => recordId(typeof value === 'string' ? value : ''); // Why: The box says which saved draft it began as.
const loadForReply = (inquiryId) => db('inquiries as i').join('contacts as c', 'c.contact_id', 'i.contact_id').where('i.inquiry_id', inquiryId).whereNull('i.archived_at').select('i.inquiry_id', 'i.inquiry_type', 'i.message', 'i.owner_user_id', 'i.status', 'c.full_name as contact_name', 'c.email as contact_email').first(); // owner_user_id and status: Note 2, a reply needs both saved first.
const showReply = (res, inquiry, extra = {}) => res.render('admin/inquiry-reply', { title: `Reply to inquiry ${inquiry.inquiry_id} | SR&C`, description: 'Reply to an inquiry.', noindex: true, inquiry, replyBlocked: replyBlocked(inquiry), draft: null, aiReady: replyDraft.available(), subject: 'Re: your message to SR&C', body: '', note: '', error: '', emailOff: process.env.NODE_ENV === 'production' && !emailReady(), ...extra }); // Why: emailOff tells staff before they write that nothing can be sent.
// The reply page on its own address. It opens with an empty box and sends nothing.
router.get('/:id/reply', requireRole('admin'), async (req, res, next) => {
  try {
    const inquiry = recordId(req.params.id) && await loadForReply(recordId(req.params.id));
    if (!inquiry) return res.redirect('/admin/inquiries?error=1');
    showReply(res, inquiry);
  } catch (error) { next(error); }
});
// "Draft again with AI" as a plain form post, for when the page script has not run.
// It shows the reply page again with the new draft and sends nothing.
router.post('/:id/draft', requireRole('editor'), async (req, res, next) => {
  try {
    const inquiry = recordId(req.params.id) && await loadForReply(recordId(req.params.id));
    if (!inquiry) return res.redirect('/admin/inquiries?error=1');
    // Why: The button sits in the reply form, so a subject the person already typed is kept.
    const subject = typeof req.body.subject === 'string' && req.body.subject.trim() ? req.body.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 150) : undefined;
    const priorId = draftIdFrom(req.body.draft_id); // Why: A failed redraw keeps the text and what it began as.
    const kept = { ...(subject ? { subject } : {}), body: typeof req.body.body === 'string' ? req.body.body.slice(0, 4000) : '', draft: priorId ? await replyDraft.findForInquiry(inquiry.inquiry_id, priorId) : null };
    if (!replyDraft.available()) return showReply(res, inquiry, { ...kept, error: 'AI drafts are not switched on.' });
    try {
      const draft = await replyDraft.again(inquiry, req.staffUser, form.INQUIRY_TYPES); // Saves the draft and records crm_reply_drafted.
      return showReply(res, inquiry, { ...kept, body: draft.body, draft });
    } catch (err) {
      console.error('Reply draft failed:', err.statusCode || err.name); // Why: Provider errors can echo the visitor's words.
      return showReply(res, inquiry, { ...kept, error: "Couldn't write a draft. Your text is unchanged." });
    }
  } catch (error) { next(error); }
});
// Note 1: the inquiry page script asks for the first draft after the page has loaded,
// and "Draft again with AI" asks for a new one. Both answer in JSON and never send anything.
// Why null is a normal answer: with AI off, a reply already sent, or Google failing, the box just stays empty.
router.post('/:id/drafts/first', requireRole('editor'), async (req, res, next) => {
  try {
    const inquiry = recordId(req.params.id) && await loadForReply(recordId(req.params.id));
    if (!inquiry) return res.status(404).json({ draft: null });
    const draft = await replyDraft.first(inquiry, req.staffUser, form.INQUIRY_TYPES);
    res.set('Cache-Control', 'no-store').json({ draft: draft ? { id: draft.reply_draft_id, body: draft.body } : null });
  } catch (error) { next(error); }
});
// Why 503 and 502 with no draft: the page script keeps the staff member's text on any failure.
router.post('/:id/drafts/again', requireRole('editor'), async (req, res, next) => {
  try {
    const inquiry = recordId(req.params.id) && await loadForReply(recordId(req.params.id));
    if (!inquiry) return res.status(404).json({ draft: null });
    if (!replyDraft.available()) return res.status(503).json({ draft: null });
    try {
      const draft = await replyDraft.again(inquiry, req.staffUser, form.INQUIRY_TYPES);
      return res.set('Cache-Control', 'no-store').json({ draft: { id: draft.reply_draft_id, body: draft.body } });
    } catch (err) {
      console.error('Reply draft failed:', err.statusCode || err.name); // Why: Provider errors can echo the visitor's words.
      return res.status(502).json({ draft: null });
    }
  } catch (error) { next(error); }
});
// Send the reply. Why this order: the email goes first, and the note and audit
// row are written only after it was accepted, so the record never says
// "emailed" for a message that did not go.
router.post('/:id/reply', requireRole('editor'), async (req, res, next) => {
  const inquiryId = recordId(req.params.id);
  const subject = typeof req.body.subject === 'string' ? req.body.subject.replace(/[\r\n]+/g, ' ').trim() : ''; // Why: A subject must never carry header breaks.
  const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
  try {
    const inquiry = inquiryId && await loadForReply(inquiryId);
    if (!inquiry) return res.redirect('/admin/inquiries?error=1');
    const draftId = draftIdFrom(req.body.draft_id);
    const draft = draftId ? await replyDraft.findForInquiry(inquiryId, draftId) : null;
    // Note 2: read from the saved inquiry, never from the form. The typed text stays in the box.
    if (replyBlocked(inquiry)) return showReply(res, inquiry, { subject, body, draft, error: BLOCKED_MESSAGE });
    // Why: every refusal shows the page again with the typed subject and text, so nothing is retyped.
    if (!subject || subject.length > 150 || !body || body.length > 4000) return showReply(res, inquiry, { subject, body, draft, error: 'Add a subject (up to 150 characters) and a reply (up to 4,000).' });
    let mail; // Why: Only a message SES accepted may be recorded as sent.
    try { mail = await deliver({ to: inquiry.contact_email, subject, text: body, kind: 'staff_reply', inquiryId }); } catch (err) {
      console.error(`Reply failed for inquiry ${inquiryId}: ${err.name}`);
      const permanent = ['MessageRejected', 'MailFromDomainNotVerifiedException', 'AccountSuspendedException', 'SendingPausedException', 'AccessDeniedException', 'CredentialsProviderError'].includes(err && err.name); // Why: These fail the same way every time, so "try again" would waste staff time.
      return showReply(res, inquiry, { subject, body, draft, error: permanent ? 'The email was not sent and trying again will not help. Your text is kept here. Send it from your own mailbox, then add a note on the inquiry.' : 'The email was not sent. Your text is kept here. Try again in a minute.' });
    }
    // Why: With email off the message only reaches the server log. On the live site that must not leave a "sent" note; on a developer's machine the log is the inbox, so the flow carries on.
    if (!(mail && mail.sent) && process.env.NODE_ENV === 'production') return showReply(res, inquiry, { subject, body, draft, error: 'Nothing was sent: email is not switched on. Your text is kept here.' });
    // Why one transaction: the note, the draft link and the audit row are saved together or not at all.
    await db.transaction(async (trx) => {
      const [note] = await trx('inquiry_notes').insert({ inquiry_id: inquiryId, author_user_id: req.staffUser.staff_user_id, body: `Emailed a reply to ${inquiry.contact_email}:\n\n${body}` }).returning('inquiry_note_id'); // Why: Keep what was sent with the record.
      // Note 2: the old "New becomes Contacted" step is gone, because a reply can no longer be sent while the status is New.
      // Note 1: Activity says "Started from an AI draft." when the box began as a saved draft.
      if (draft) await trx('inquiry_reply_drafts').where({ reply_draft_id: draft.reply_draft_id, inquiry_id: inquiryId }).update({ used_in_note_id: note.inquiry_note_id });
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_reply_sent', target_type: 'inquiry', target_key: String(inquiryId), details: draft ? { from_ai_draft: true } : {} });
    });
    res.redirect(`/admin/inquiries/${inquiryId}?saved=1`);
  } catch (error) { next(error); }
});

// Why: Edit shared submitter details without changing the original inquiry history.
router.post('/:id/contact', requireRole('editor'), async (req, res, next) => { // Why: Let editors and admins correct a contact record from its inquiry.
  const inquiryId = recordId(req.params.id); // Why: Validate the inquiry key before reading submitted contact fields.
  const value = (key, max) => typeof req.body[key] === 'string' ? req.body[key].trim().slice(0, max) : ''; // Why: Bound each scalar before validation or storage.
  const contact = { full_name: value('full_name', 120), email: value('email', 254).toLowerCase(), phone: value('phone', 40), organization: value('organization', 160), country: value('country', 60), state_region: value('state_region', 60) }; // Why: Limit edits to fields already collected by the contact form.
  if (!inquiryId || !contact.full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(contact.email) || !form.COUNTRIES.includes(contact.country)) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Why: Reject incomplete or unsupported contact values before writing.
  try { // Why: Update the shared contact and attribute the edit as one operation.
    const updated = await db.transaction(async (trx) => { // Why: Prevent a contact edit without its staff audit record.
      const inquiry = await trx('inquiries').where({ inquiry_id: inquiryId }).whereNull('archived_at').first('contact_id'); // Why: Only edit contacts through an active inquiry.
      if (!inquiry) return false; // Why: Keep missing and archived records read-only.
      const count = await trx('contacts').where({ contact_id: inquiry.contact_id }).update(contact); // Why: Update the shared contact row used by its inquiries.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_contact_updated', target_type: 'contact', target_key: String(inquiry.contact_id), details: { fields: Object.keys(contact) } }); // Why: Log which fields changed without copying personal information.
      return Boolean(count); // Why: Redirect only after the contact row was updated.
    }); // Why: Commit the shared contact edit and its audit event together.
    return res.redirect(`/admin/inquiries/${inquiryId}?${updated ? 'saved=1' : 'error=1'}`); // Why: Return to the inquiry with a clear result state.
  } catch (error) { // Why: Keep database errors inside the shared route handler.
    if (error.code === '23505') return res.redirect(`/admin/inquiries/${inquiryId}?error=1`); // Why: Show a form error when another contact already uses this email.
    next(error); // Why: Preserve unexpected database diagnostics for the server log.
  } // Why: Finish editing the shared contact record.
}); // Why: Finish registering the editor-only contact update.

// Why: Hide an inquiry from active work without deleting its contact, notes or answers.
router.post('/:id/archive', requireRole('editor'), async (req, res, next) => { // Why: Restrict archive changes to editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the target inquiry before changing its active state.
  if (!inquiryId) return res.redirect('/admin/inquiries?error=1'); // Why: Reject malformed IDs without querying the database.
  try { // Why: Keep the archive timestamp, staff attribution and audit event in one transaction.
    await db.transaction(async (trx) => { // Why: Ensure an archive never appears without its audit entry.
      const count = await trx('inquiries').where({ inquiry_id: inquiryId }).whereNull('archived_at').update({ archived_at: trx.fn.now(), archived_by_user_id: req.staffUser.staff_user_id }); // Why: Archive only an active inquiry and retain who did it.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_inquiry_archived', target_type: 'inquiry', target_key: String(inquiryId) }); // Why: Log the archive without copying inquiry or contact content.
    }); // Why: Commit archive metadata and its staff audit event together.
    return res.redirect('/admin/inquiries'); // Why: Keep archived work out of the active queue after the action.
  } catch (error) { // Why: Keep database failures in the shared error handler.
    next(error); // Why: Do not claim success when archive or audit storage fails.
  } // Why: Finish archiving one inquiry.
}); // Why: Finish registering reversible inquiry archive.

// Why: Restore a previously archived inquiry without recreating any related records.
router.post('/:id/restore', requireRole('editor'), async (req, res, next) => { // Why: Restrict restoration to editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the record key before querying archived data.
  if (!inquiryId) return res.redirect('/admin/inquiries?archived=1&error=1'); // Why: Keep malformed IDs out of the restore query.
  try { // Why: Keep the restored state and its audit record atomic.
    await db.transaction(async (trx) => { // Why: Never restore a row without recording who restored it.
      const count = await trx('inquiries').where({ inquiry_id: inquiryId }).whereNotNull('archived_at').update({ archived_at: null, archived_by_user_id: null }); // Why: Restore only archived inquiries and clear the current archive attribution.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_inquiry_restored', target_type: 'inquiry', target_key: String(inquiryId) }); // Why: Keep restoration visible in the staff audit log.
    }); // Why: Commit the active state and staff attribution together.
    return res.redirect(`/admin/inquiries/${inquiryId}?saved=1`); // Why: Let staff continue from the restored inquiry details.
  } catch (error) { // Why: Route unexpected database errors through Express.
    next(error); // Why: Avoid claiming an inquiry was restored after an error.
  } // Why: Finish restoring one inquiry.
}); // Why: Finish registering inquiry restoration.

router.post('/:id/notes', requireRole('editor'), async (req, res, next) => { // Allow editors to add private internal notes.
  const inquiryId = recordId(req.params.id); // Validate the inquiry key before insertion.
  const body = typeof req.body.body === 'string' ? req.body.body.trim() : ''; // Reject non-text form values without coercion.
  if (!inquiryId || !body || body.length > 4000) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Require a short non-empty note.
  try { // Keep the author ID tied to the authenticated session, never the submitted form.
    const created = await db.transaction(async (trx) => { // Why: Do not leave a saved note without its staff audit event.
      if (!(await hasActiveInquiry(trx, inquiryId))) return false; // Why: Keep archived inquiries read-only until staff restores them.
      await trx('inquiry_notes').insert({ inquiry_id: inquiryId, author_user_id: req.staffUser.staff_user_id, body }); // Why: Store the note privately with the signed-in staff member as author.
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_note_added', target_type: 'inquiry', target_key: String(inquiryId) }); // Why: Log the note action without duplicating private note content.
      return true; // Why: Report whether the note and audit entry were created.
    }); // Why: Commit the note and its attribution together.
    return res.redirect(`/admin/inquiries/${inquiryId}?${created ? 'saved=1' : 'error=1'}`); // Why: Show whether the note was saved.
  } catch (error) { // Preserve database failures for normal server handling.
    next(error); // Do not report a saved note when the insert failed.
  } // Finish saving one internal note.
}); // Finish registering the editor-only private note action.
// Why: Let staff revise internal notes while preserving their original author and date.
router.post('/:id/notes/:noteId', requireRole('editor'), async (req, res, next) => { // Why: Restrict note edits to authenticated editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the parent inquiry key.
  const noteId = recordId(req.params.noteId); // Why: Validate the note key before updating its body.
  const body = typeof req.body.body === 'string' ? req.body.body.trim() : ''; // Why: Accept only a bounded plain-text note value.
  if (!inquiryId || !noteId || !body || body.length > 4000) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Why: Reject malformed or empty note edits.
  try { // Why: Keep the note update and its audit event together.
    const updated = await db.transaction(async (trx) => { // Why: Preserve an audit record for every successful edit.
      if (!(await hasActiveInquiry(trx, inquiryId))) return; // Why: Keep child records read-only when their inquiry is archived.
      const count = await trx('inquiry_notes').where({ inquiry_id: inquiryId, inquiry_note_id: noteId }).whereNull('archived_at').update({ body }); // Why: Update only a live note that belongs to this inquiry.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_note_updated', target_type: 'inquiry_note', target_key: String(noteId) }); // Why: Log the edit without copying private note text.
      return Boolean(count); // Why: Report an error when the note is missing or already archived.
    }); // Why: Commit the note edit and its staff attribution atomically.
    return res.redirect(`/admin/inquiries/${inquiryId}?${updated ? 'saved=1' : 'error=1'}`); // Why: Return an accurate result state after the edit.
  } catch (error) { // Why: Route database failures through the shared handler.
    next(error); // Why: Do not report a saved note if its update failed.
  } // Why: Finish editing one staff note.
}); // Why: Finish registering note update.

// Why: Archive notes reversibly so accidental removal does not destroy staff history.
router.post('/:id/notes/:noteId/archive', requireRole('editor'), async (req, res, next) => { // Why: Restrict note archives to editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the parent inquiry key.
  const noteId = recordId(req.params.noteId); // Why: Validate the note key before archiving it.
  if (!inquiryId || !noteId) return res.redirect('/admin/inquiries?error=1'); // Why: Reject malformed note and inquiry identifiers.
  try { // Why: Keep archive state and staff attribution in one transaction.
    const archived = await db.transaction(async (trx) => { // Why: Ensure each note archive has a matching audit event.
      if (!(await hasActiveInquiry(trx, inquiryId))) return; // Why: Require staff to restore the inquiry before changing its notes.
      const count = await trx('inquiry_notes').where({ inquiry_id: inquiryId, inquiry_note_id: noteId }).whereNull('archived_at').update({ archived_at: trx.fn.now(), archived_by_user_id: req.staffUser.staff_user_id }); // Why: Archive only the note linked to this inquiry.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_note_archived', target_type: 'inquiry_note', target_key: String(noteId) }); // Why: Attribute the archive without copying the note body.
      return Boolean(count); // Why: Report whether an active note was archived.
    }); // Why: Commit archive metadata and the audit event together.
    return res.redirect(`/admin/inquiries/${inquiryId}?${archived ? 'saved=1' : 'error=1'}`); // Why: Show whether the note archive changed a record.
  } catch (error) { // Why: Keep database errors in the shared route handler.
    next(error); // Why: Avoid reporting a successful archive when the write failed.
  } // Why: Finish archiving one note.
}); // Why: Finish registering note archive.

// Why: Restore a note with its original author, body and creation time intact.
router.post('/:id/notes/:noteId/restore', requireRole('editor'), async (req, res, next) => { // Why: Restrict note restoration to editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the parent inquiry key.
  const noteId = recordId(req.params.noteId); // Why: Validate the note key before restoring it.
  if (!inquiryId || !noteId) return res.redirect('/admin/inquiries?error=1'); // Why: Reject malformed note and inquiry identifiers.
  try { // Why: Keep restore state and staff audit in one transaction.
    const restored = await db.transaction(async (trx) => { // Why: Ensure each restoration has an attributable event.
      if (!(await hasActiveInquiry(trx, inquiryId))) return; // Why: Require staff to restore the inquiry before its note.
      const count = await trx('inquiry_notes').where({ inquiry_id: inquiryId, inquiry_note_id: noteId }).whereNotNull('archived_at').update({ archived_at: null, archived_by_user_id: null }); // Why: Restore only an archived note belonging to this inquiry.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_note_restored', target_type: 'inquiry_note', target_key: String(noteId) }); // Why: Keep restoration visible in the staff audit log.
      return Boolean(count); // Why: Report whether an archived note was restored.
    }); // Why: Commit note restoration and its attribution together.
    return res.redirect(`/admin/inquiries/${inquiryId}?${restored ? 'saved=1' : 'error=1'}`); // Why: Show whether the note restoration changed a record.
  } catch (error) { // Why: Keep database failures inside the normal Express error path.
    next(error); // Why: Avoid claiming a note was restored if storage failed.
  } // Why: Finish restoring one note.
}); // Why: Finish registering note restoration.

router.post('/:id/contacts', requireRole('editor'), async (req, res, next) => { // Allow editors to attach another person to an inquiry.
  const inquiryId = recordId(req.params.id); // Validate the target inquiry before reading contact fields.
  const value = (key, max) => typeof req.body[key] === 'string' ? req.body[key].trim().slice(0, max) : ''; // Bound every optional contact field before storage.
  const contact = { full_name: value('full_name', 120), email: value('email', 254).toLowerCase(), phone: value('phone', 40), organization: value('organization', 160), contact_role: value('contact_role', 120) }; // Keep additional contact data limited to the form fields.
  if (!inquiryId || !contact.full_name || (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(contact.email))) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Require a name and validate any optional email.
  try { // Verify the parent inquiry exists before attaching an additional person.
    const created = await db.transaction(async (trx) => { // Why: Keep added contact changes aligned with their audit record.
      if (!(await hasActiveInquiry(trx, inquiryId))) return false; // Why: Keep archived inquiries read-only until staff restores them.
      await trx('inquiry_additional_contacts').insert({ inquiry_id: inquiryId, full_name: contact.full_name, email: contact.email || null, phone: contact.phone || null, organization: contact.organization || null, contact_role: contact.contact_role || null }); // Why: Save only the additional contact and its inquiry link.
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_contact_added', target_type: 'inquiry', target_key: String(inquiryId) }); // Why: Record that staff added a contact without copying its personal data into the log.
      return true; // Why: Report whether the contact and its audit event were created.
    }); // Why: Commit the contact and its attribution together.
    return res.redirect(`/admin/inquiries/${inquiryId}?${created ? 'saved=1' : 'error=1'}`); // Why: Show whether the contact was saved.
  } catch (error) { // Preserve errors for the common Express handler.
    next(error); // Avoid exposing the submitted contact data in an error page.
  } // Finish attaching one additional contact.
}); // Finish registering the editor-only additional contact action.
// Why: Let staff correct an additional contact without changing the main submitter record.
router.post('/:id/contacts/:contactId', requireRole('editor'), async (req, res, next) => { // Why: Restrict additional-contact edits to editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the parent inquiry key.
  const contactId = recordId(req.params.contactId); // Why: Validate the additional-contact key.
  const value = (key, max) => typeof req.body[key] === 'string' ? req.body[key].trim().slice(0, max) : ''; // Why: Bound every submitted contact field before storage.
  const contact = { full_name: value('full_name', 120), email: value('email', 254).toLowerCase(), phone: value('phone', 40), organization: value('organization', 160), contact_role: value('contact_role', 120) }; // Why: Match existing table field limits.
  if (!inquiryId || !contactId || !contact.full_name || (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(contact.email))) return res.redirect(inquiryId ? `/admin/inquiries/${inquiryId}?error=1` : '/admin/inquiries?error=1'); // Why: Reject malformed IDs, missing names or invalid optional email addresses.
  try { // Why: Keep the child update and staff audit record together.
    const updated = await db.transaction(async (trx) => { // Why: Do not leave a contact edit without its audit entry.
      if (!(await hasActiveInquiry(trx, inquiryId))) return; // Why: Do not modify a child of a missing or archived inquiry.
      const count = await trx('inquiry_additional_contacts').where({ inquiry_id: inquiryId, additional_contact_id: contactId }).whereNull('archived_at').update({ full_name: contact.full_name, email: contact.email || null, phone: contact.phone || null, organization: contact.organization || null, contact_role: contact.contact_role || null }); // Why: Update only the active contact linked to this inquiry.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_additional_contact_updated', target_type: 'inquiry_additional_contact', target_key: String(contactId), details: { fields: Object.keys(contact) } }); // Why: Log the edit scope without putting personal details in the audit row.
      return Boolean(count); // Why: Report an error if the contact is missing or archived.
    }); // Why: Commit the child edit and its attribution atomically.
    return res.redirect(`/admin/inquiries/${inquiryId}?${updated ? 'saved=1' : 'error=1'}`); // Why: Show the result of the child edit accurately.
  } catch (error) { // Why: Route database failures through the shared handler.
    next(error); // Why: Do not report a saved contact if its update failed.
  } // Why: Finish editing one additional contact.
}); // Why: Finish registering additional-contact update.

// Why: Hide an additional contact reversibly while keeping the inquiry history intact.
router.post('/:id/contacts/:contactId/archive', requireRole('editor'), async (req, res, next) => { // Why: Restrict additional-contact archives to editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the parent inquiry key.
  const contactId = recordId(req.params.contactId); // Why: Validate the additional-contact key.
  if (!inquiryId || !contactId) return res.redirect('/admin/inquiries?error=1'); // Why: Reject malformed identifiers before database access.
  try { // Why: Keep the archive state and audit event atomic.
    const archived = await db.transaction(async (trx) => { // Why: Preserve a matching audit event for each successful archive.
      if (!(await hasActiveInquiry(trx, inquiryId))) return; // Why: Require staff to restore the inquiry before changing its contacts.
      const count = await trx('inquiry_additional_contacts').where({ inquiry_id: inquiryId, additional_contact_id: contactId }).whereNull('archived_at').update({ archived_at: trx.fn.now(), archived_by_user_id: req.staffUser.staff_user_id }); // Why: Archive only the contact attached to this inquiry.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_additional_contact_archived', target_type: 'inquiry_additional_contact', target_key: String(contactId) }); // Why: Attribute the archive without copying personal details.
      return Boolean(count); // Why: Report whether an active contact was archived.
    }); // Why: Commit archive metadata and its staff audit event together.
    return res.redirect(`/admin/inquiries/${inquiryId}?${archived ? 'saved=1' : 'error=1'}`); // Why: Show whether the contact archive changed a record.
  } catch (error) { // Why: Route database errors through the shared Express handler.
    next(error); // Why: Avoid claiming success when the archive failed.
  } // Why: Finish archiving one additional contact.
}); // Why: Finish registering additional-contact archive.

// Why: Restore an additional contact with its saved inquiry link and fields intact.
router.post('/:id/contacts/:contactId/restore', requireRole('editor'), async (req, res, next) => { // Why: Restrict restoration to editors and admins.
  const inquiryId = recordId(req.params.id); // Why: Validate the parent inquiry key.
  const contactId = recordId(req.params.contactId); // Why: Validate the additional-contact key.
  if (!inquiryId || !contactId) return res.redirect('/admin/inquiries?error=1'); // Why: Reject malformed identifiers before restoring.
  try { // Why: Keep the restore operation and its audit event in one transaction.
    const restored = await db.transaction(async (trx) => { // Why: Ensure each restoration has an attributable event.
      if (!(await hasActiveInquiry(trx, inquiryId))) return; // Why: Require staff to restore the inquiry before its contact.
      const count = await trx('inquiry_additional_contacts').where({ inquiry_id: inquiryId, additional_contact_id: contactId }).whereNotNull('archived_at').update({ archived_at: null, archived_by_user_id: null }); // Why: Restore only an archived contact belonging to this inquiry.
      if (count) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'crm_additional_contact_restored', target_type: 'inquiry_additional_contact', target_key: String(contactId) }); // Why: Keep restoration visible in the staff audit log.
      return Boolean(count); // Why: Report whether an archived contact was restored.
    }); // Why: Commit the restored state and attribution together.
    return res.redirect(`/admin/inquiries/${inquiryId}?${restored ? 'saved=1' : 'error=1'}`); // Why: Show whether restoration changed a record.
  } catch (error) { // Why: Route database errors through the shared Express handler.
    next(error); // Why: Avoid claiming restoration when the write failed.
  } // Why: Finish restoring one additional contact.
}); // Why: Finish registering additional-contact restoration.

module.exports = router; // Export the feature router for the admin route tree.
