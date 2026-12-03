// Review Queue: field reports wait here until an editor or admin approves
// them. Approving is the only step that changes public numbers, because
// services/results.js reads approved entries only.

const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const { ENTRY_TYPES, UUID } = require('../../services/fieldEntries');

const router = express.Router();
const STATUSES = { pending: 'Waiting for review', approved: 'Approved', rejected: 'Rejected' };
const FIGURES = {
  people_served: 'People served', employees: 'Workers', hours_worked: 'Hours worked',
  monthly_revenue: 'Money in (SBD)', monthly_costs: 'Money out (SBD)',
  students_enrolled: 'Students enrolled', tuition_paid: 'Tuition paid (SBD)',
};

// The Review Queue list for one status tab (pending by default), with each report's
// figures and photos. Admins only in practice (the gate in workspaces.js).
router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const status = STATUSES[req.query.status] ? req.query.status : 'pending';
    const entries = await db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .leftJoin('staff_users as s', 's.staff_user_id', 'e.recorded_by')
      .where('e.review_status', status)
      .select('e.*', 'p.name as project_name', 's.full_name as recorded_by_name')
      .orderBy([{ column: 'e.entry_date', order: status === 'pending' ? 'asc' : 'desc' }, { column: 'e.created_at', order: 'asc' }])
      .limit(100);
    const photos = entries.length
      ? await db('field_photos').whereIn('entry_id', entries.map((e) => e.entry_id)).select('photo_id', 'entry_id', 'width', 'height', 'shows_people').orderBy('created_at')
      : [];
    for (const entry of entries) {
      entry.photos = photos.filter((p) => p.entry_id === entry.entry_id);
      entry.figures = Object.entries(FIGURES).filter(([key]) => entry[key] !== null && entry[key] !== undefined).map(([key, label]) => ({ label, value: Number(entry[key]).toLocaleString('en-US') }));
    }
    res.set('Cache-Control', 'no-store');
    res.render('admin/review', {
      title: 'Review Queue | SR&C staff', description: 'Approve or reject field reports.', noindex: true,
      entries, status, statuses: STATUSES, entryTypes: ENTRY_TYPES,
      canDecide: ['editor', 'admin'].includes(req.staffUser.role),
      notice: req.query.notice === 'approved' ? 'Report approved. Public numbers now include it.' : req.query.notice === 'rejected' ? 'Report rejected.' : null,
    });
  } catch (error) {
    next(error);
  }
});

// Approve, reject or move back to review. Approving is what makes a report count in
// the public results (services/results.js reads approved rows on every page load).
router.post('/:entryId/:decision', staffAuth.requireRole('editor'), async (req, res, next) => {
  try {
    const { entryId, decision } = req.params;
    const newStatus = { approve: 'approved', reject: 'rejected', reopen: 'pending' }[decision];
    if (!newStatus || !UUID.test(entryId)) return res.status(404).render('public/message', { title: 'Not found', description: 'That report does not exist.', noindex: true, heading: 'Report not found', body: 'Go back to the Review Queue and choose a listed report.' });
    // The decision and its change-log entry are saved together, so every
    // approval that changes public numbers shows who made it.
    await db.transaction(async (trx) => {
      const changed = await trx('field_entries').where({ entry_id: entryId.toLowerCase() }).update({ review_status: newStatus });
      if (changed) await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: `field_entry_${decision}`, target_type: 'field_entry', target_key: entryId.toLowerCase(), details: {} });
    });
    res.redirect(`/admin/review?notice=${newStatus === 'pending' ? '' : newStatus}`);
  } catch (error) {
    next(error);
  }
});

module.exports = router;

// Field photos are private until consent is recorded and a page uses them,
// so they are only served to signed-in staff.
module.exports.photos = express.Router().get('/:photoId', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    if (!UUID.test(req.params.photoId)) return res.sendStatus(404);
    const photo = await db('field_photos').where({ photo_id: req.params.photoId.toLowerCase() }).first('bytes');
    if (!photo) return res.sendStatus(404);
    res.set('Cache-Control', 'private, max-age=3600');
    res.type('image/jpeg').send(photo.bytes);
  } catch (error) {
    next(error);
  }
});
