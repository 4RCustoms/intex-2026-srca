// Contacts directory: one row per person who has written to SRCA, with how far
// the relationship has got. Read only. Staff change a person's details and
// status from their inquiry, so there is one place to edit and one change log.
const express = require('express');
const db = require('../../db/knex');
const form = require('../../services/inquiryForm');
const { requireRole } = require('../../services/staffAuth');
// Why: Viewers see names, emails and phones in full here (Kyle, 3 Dec 2026), so nothing is masked.
const viewAudit = require('../../services/viewAudit'); // Record who opened which record.

const router = express.Router();
const PAGE_SIZE = 50;
const STAGES = { partner_donor: 'Partner/Donor', in_conversation: 'In conversation', contacted: 'Contacted', new: 'New', closed: 'Closed' };
const statuses = { new: 'New', contacted: 'Contacted', in_conversation: 'In conversation', partner_donor: 'Partner/Donor', closed: 'Closed' };

// A person's stage is the furthest any of their active inquiries has got.
const STAGE_SQL = `CASE
  WHEN bool_or(i.status = 'partner_donor') THEN 'partner_donor'
  WHEN bool_or(i.status = 'in_conversation') THEN 'in_conversation'
  WHEN bool_or(i.status = 'contacted') THEN 'contacted'
  WHEN bool_or(i.status = 'new') THEN 'new'
  WHEN count(i.inquiry_id) > 0 THEN 'closed'
  ELSE 'none' END`;

// Why: A query value can arrive as a list (?q=a&q=b). Anything that is not one string is treated as empty.
const scalar = (value) => (typeof value === 'string' ? value : '');
// Why: Only a whole number is looked up, so a made-up address never reaches the query.
const recordId = (value) => (/^\d+$/u.test(value || '') && Number.isSafeInteger(Number(value)) ? Number(value) : null);

// The contacts list with search, stage filter and pages. Every role may read it.
router.get('/', requireRole('viewer'), viewAudit.opened('Contacts'), async (req, res, next) => {
  try {
    // Why: The search text and page number come from the address, so both are capped and cannot ask for a huge search or offset.
    const q = scalar(req.query.q).trim().slice(0, 100);
    const stage = Object.hasOwn(STAGES, scalar(req.query.stage)) ? scalar(req.query.stage) : '';
    const page = Math.max(1, Math.min(Number(scalar(req.query.page)) || 1, 10000));
    const query = db('contacts as c')
      // Why: Archived inquiries are left out of the join, so they do not count towards a person's stage.
      // A left join keeps people who have no active inquiry on the list.
      .leftJoin('inquiries as i', function join() { this.on('i.contact_id', 'c.contact_id').andOnNull('i.archived_at'); })
      .groupBy('c.contact_id')
      .select('c.contact_id', 'c.full_name', 'c.email', 'c.organization', 'c.country', 'c.newsletter_opt_in',
        db.raw('count(i.inquiry_id)::int as inquiry_count'),
        db.raw('max(i.created_at) as last_inquiry_at'),
        db.raw("string_agg(DISTINCT i.inquiry_type::text, ',') as types"),
        db.raw(`${STAGE_SQL} as stage`));
    if (q) {
      const like = `%${q.replace(/[\\%_]/gu, '\\$&')}%`; // Why: Treat typed % and _ as plain text.
      query.where((b) => b.whereRaw('c.full_name ilike ?', [like]).orWhereRaw('c.email ilike ?', [like]).orWhereRaw('c.organization ilike ?', [like]));
    }
    // Why: The stage is worked out per person after grouping, so it is filtered with HAVING, not WHERE.
    if (stage) query.havingRaw(`${STAGE_SQL} = ?`, [stage]);
    // The count runs over the same filtered query, so the page numbers match the list.
    const total = Number((await db.from(query.clone().as('t')).count('* as n').first()).n);
    const contacts = await query.orderByRaw('max(i.created_at) desc nulls last, c.contact_id desc').limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);
    res.render('admin/contacts', {
      title: 'Contacts | SR&C', description: 'People who have written to SR&C.', noindex: true,
      contacts, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), filters: { q, stage },
      stages: STAGES, inquiryTypes: form.INQUIRY_TYPES,
    });
  } catch (error) { next(error); }
});

// One contact and their inquiries. Opening it is recorded (services/viewAudit.js).
router.get('/:id', requireRole('viewer'), async (req, res, next) => {
  try {
    const id = recordId(req.params.id);
    const contact = id && await db('contacts').where({ contact_id: id }).first();
    if (!contact) return res.status(404).render('public/message', { title: 'Contact not found', description: 'This contact does not exist.', noindex: true, heading: 'Contact not found', body: 'Return to the contacts list and choose a person.' });
    const inquiries = await db('inquiries as i').leftJoin('staff_users as s', 's.staff_user_id', 'i.owner_user_id')
      .where('i.contact_id', id).select('i.inquiry_id', 'i.inquiry_type', 'i.status', 'i.created_at', 'i.archived_at', 's.full_name as owner_name').orderBy('i.created_at', 'desc');
    await viewAudit.record(req.staffUser, 'contact', id);
    // Why: Only admins see who else has opened this record.
    const recentViews = req.staffUser.role === 'admin' ? await viewAudit.recent('contact', id) : [];
    res.render('admin/contact', { title: `${contact.full_name} | SR&C`, description: 'Contact details.', noindex: true, contact, inquiries, statuses, inquiryTypes: form.INQUIRY_TYPES, recentViews });
  } catch (error) { next(error); }
});

module.exports = router;
