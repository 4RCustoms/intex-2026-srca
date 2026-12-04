// Who opened which CRM record. Why: contact details are personal data; if
// they leak, SRCA needs to know who had looked at them. Only the staff member,
// the record's ID and the time are stored, never the contact's details.
const db = require('../db/knex');

// Why: `page` is a staff page that lists private records (Kyle, 3 Dec 2026: every role may open them, so the team sees who looked).
const ACTIONS = { inquiry: 'crm_inquiry_viewed', contact: 'crm_contact_viewed', page: 'admin_page_viewed' };
// Why: Refreshing a page or coming back to it within 10 minutes is the same
// visit, so it is recorded once, not on every page load.
const REPEAT_MS = 10 * 60 * 1000;

// Saves that this staff member opened this record, unless they already did in
// the last 10 minutes. Rows are only added here, never changed.
async function record(staffUser, targetType, targetKey) {
  const action = ACTIONS[targetType];
  const key = String(targetKey);
  const recent = await db('staff_audit_events')
    .where({ staff_user_id: staffUser.staff_user_id, action, target_type: targetType, target_key: key })
    .where('created_at', '>', new Date(Date.now() - REPEAT_MS))
    .first('staff_audit_event_id');
  if (recent) return;
  await db('staff_audit_events').insert({ staff_user_id: staffUser.staff_user_id, action, target_type: targetType, target_key: key });
}

// The latest views of one record, for admins.
function recent(targetType, targetKey, limit = 20) {
  return db('staff_audit_events as a').join('staff_users as s', 's.staff_user_id', 'a.staff_user_id')
    .where({ 'a.action': ACTIONS[targetType], 'a.target_type': targetType, 'a.target_key': String(targetKey) })
    // Why: Newest first with a limit, so the panel stays short however often a
    // record has been opened.
    .select('s.full_name as staff_name', 's.role', 'a.created_at').orderBy('a.created_at', 'desc').limit(limit);
}

// Route middleware: records that this person opened the named page, then
// carries on. Use it after the role check, on GET routes only.
function opened(name) {
  // Why: If the view cannot be recorded the error is passed on and the page is
  // not shown, so nobody reads private records without a trace.
  return (req, res, next) => record(req.staffUser, 'page', typeof name === 'function' ? name(req) : name).then(() => next(), next);
}

module.exports = { ACTIONS, record, recent, opened };
