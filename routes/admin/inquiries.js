// Keep CRM record routes separate so status changes and private notes share the same access checks.
const express = require('express'); // Reuse the app's existing router and request parsing.
const db = require('../../db/knex'); // Read and write inquiry details through Knex parameters.
const form = require('../../services/inquiryForm'); // Reuse labels for inquiry types and support categories.
const { requireRole } = require('../../services/staffAuth'); // Require a staff role on every CRM action.
const router = express.Router(); // Mount these routes below the authenticated admin prefix.
const statuses = { new: 'New', contacted: 'Contacted', in_conversation: 'In conversation', partner_donor: 'Partner/Donor', closed: 'Closed' }; // Match the existing database enum and Trello wording.
const recordId = (value) => /^\d+$/u.test(value || '') && Number.isSafeInteger(Number(value)) ? Number(value) : null; // Reject malformed IDs before querying.
router.get('/', requireRole('viewer'), async (req, res, next) => { // Let every signed-in role view the inquiry list.
  try { // Keep query failures in the shared Express error handler.
    const inquiries = await db('inquiries as i').join('contacts as c', 'c.contact_id', 'i.contact_id').leftJoin('staff_users as s', 's.staff_user_id', 'i.owner_user_id').select('i.inquiry_id', 'i.inquiry_type', 'i.status', 'i.created_at', 'c.full_name', 'c.email', 'c.organization', 's.full_name as owner_name').orderBy('i.created_at', 'desc').limit(100); // Show recent contact context without loading message bodies into the list.
    res.render('admin/inquiries', { title: 'Inquiries | SRCA', description: 'Staff inquiry records.', noindex: true, inquiries, statuses, inquiryTypes: form.INQUIRY_TYPES }); // Use the shared staff shell and current form labels.
  } catch (error) { // Preserve database diagnostics for the server log.
    next(error); // Keep internal query details out of the staff page.
  } // Finish loading the recent inquiry list.
}); // Finish registering the CRM list route.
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
    const updated = await db('inquiries').where({ inquiry_id: inquiryId }).update({ status, owner_user_id: ownerId }); // Change only fields described by the CRM task.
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
    await db('inquiry_notes').insert({ inquiry_id: inquiryId, author_user_id: req.staffUser.staff_user_id, body }); // Store the note privately with the signed-in staff member as author.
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
    await db('inquiry_additional_contacts').insert({ inquiry_id: inquiryId, full_name: contact.full_name, email: contact.email || null, phone: contact.phone || null, organization: contact.organization || null, contact_role: contact.contact_role || null }); // Save only the additional contact and its inquiry link.
    return res.redirect(`/admin/inquiries/${inquiryId}?saved=1`); // Return to the record so staff can confirm the new contact.
  } catch (error) { // Preserve errors for the common Express handler.
    next(error); // Avoid exposing the submitted contact data in an error page.
  } // Finish attaching one additional contact.
}); // Finish registering the editor-only additional contact action.
module.exports = router; // Export the feature router for the admin route tree.
