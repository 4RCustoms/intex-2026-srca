// One readable list built from the two places staff actions are recorded:
// staff_audit_events (CRM, exports, pages, photos, field entries, staff
// accounts) and data_changes (every Data Tables edit with old and new value).
// Used by the Audit Log page and its CSV download (routes/admin/audit.js).
const db = require('../db/knex');

// Why: A plain sentence for each recorded action. Anything not listed (for
// example an action added later) still shows, with its code made readable.
const LABELS = {
  crm_csv_export: 'Exported inquiries to CSV',
  audit_log_export: 'Downloaded the audit log',
  impact_report_export: 'Downloaded an impact report',
  email_wording_changed: 'Changed the wording of an automatic email',
  crm_inquiry_updated: 'Edited an inquiry',
  crm_inquiry_archived: 'Archived an inquiry',
  crm_inquiry_restored: 'Restored an inquiry',
  crm_contact_updated: 'Edited a contact',
  crm_contact_added: 'Added a contact to an inquiry',
  crm_note_added: 'Added a note',
  crm_note_updated: 'Edited a note',
  crm_note_archived: 'Archived a note',
  crm_note_restored: 'Restored a note',
  crm_additional_contact_updated: 'Edited an additional contact',
  crm_additional_contact_archived: 'Archived an additional contact',
  crm_additional_contact_restored: 'Restored an additional contact',
  crm_reply_sent: 'Sent an email reply',
  crm_reply_drafted: 'Made an AI draft reply',
  cms_published: 'Published a page or post',
  cms_unpublished: 'Unpublished a page or post',
  cms_deleted: 'Deleted a page or post',
  cms_restored: 'Restored a page or post',
  cms_menu_changed: 'Changed a page in the menus',
  media_uploaded: 'Uploaded a photo or video',
  media_edited: 'Edited a photo or video',
  media_deleted: 'Deleted a photo or video',
  media_switched_on: 'Switched a photo or video on',
  media_switched_off: 'Switched a photo or video off',
  field_entry_approved: 'Approved a field entry',
  field_entry_rejected: 'Rejected a field entry',
  // Why: These three are the names the Review Queue really writes (routes/admin/review.js).
  field_entry_approve: 'Approved a field entry',
  field_entry_reject: 'Rejected a field entry',
  field_entry_reopen: 'Reopened a field entry',
  field_entry_uploaded: 'Sent a field report',
  field_entry_photo_uploaded: 'Sent a field photo',
  field_names_added: 'Added people or workers from a field report',
  field_entry_correction_uploaded: 'Sent a correction to a field report',
  field_entry_correction_accept: 'Accepted a correction to a field report',
  field_entry_correction_dismiss: 'Dismissed a correction to a field report',
  staff_created: 'Created a staff account',
  staff_role_changed: 'Changed a staff role',
  staff_deactivated: 'Deactivated a staff account',
  staff_reactivated: 'Turned a staff account back on',
  staff_setup_link_issued: 'Made a setup or reset link',
  staff_setup_completed: 'Finished account setup',
  staff_password_changed: 'Changed their own password',
  staff_password_reset: 'Reset a field password',
  giving_mode_changed: 'Changed the Give page mode',
  sessions_ended: 'Signed out everywhere',
  field_session_ended: 'Ended a field sign-in',
  sign_in_field: 'Signed in to the field app',
  // Why: Written by the sign-in and CRM view audit PRs (#60, #68, #70), so they read well once merged.
  sign_in_failed: 'Failed sign-in',
  sign_in_new_device: 'Signed in from a new browser',
  recovery_code_used: 'Signed in with a recovery code',
  access_reset: 'Access reset with the reset tool',
  crm_inquiry_viewed: 'Opened an inquiry',
  crm_contact_viewed: 'Opened a contact',
  admin_page_viewed: 'Opened a staff page',
  data_insert: 'Added a Data Tables row',
  data_update: 'Edited a Data Tables value',
  data_delete: 'Deleted a Data Tables row',
  project_created: 'Added a project',
  project_updated: 'Edited a project',
  project_finished: 'Marked a project as finished',
  project_reopened: 'Marked a project as active again',
  project_deleted: 'Deleted a project',
  business_updated: 'Edited a business profile',
  // University board (routes/admin/university.js).
  university_problem_added: 'Added a university problem',
  university_problem_updated: 'Edited a university problem',
  university_score_added: 'Scored a university application',
  university_score_changed: 'Changed a university score',
  university_application_approved: 'Approved a university team',
  university_application_declined: 'Marked a university team not selected',
  university_application_withdrawn: 'Marked a university team withdrawn',
  university_application_reopened: 'Reopened a university application',
  university_milestone_added: 'Added a funding milestone',
  university_milestone_removed: 'Removed a funding milestone',
  university_report_recorded: 'Recorded a progress report',
  university_funding_released: 'Recorded a funding release',
  university_release_reversed: 'Undid a funding release',
};

// Form labels for the fields a Projects or Businesses edit names.
const PROJECT_FIELDS = { pillar_id: 'pillar', kind: 'type', province: 'place', latitude: 'map point', longitude: 'map point', is_sample: 'sample' };

// The "What" filter. Each is a test on the action code.
// Why the backslashes: in LIKE an underscore matches any one character, so it
// is escaped to match a real underscore and nothing else.
const CATEGORIES = {
  exports: { label: 'Exports and downloads', where: (q) => q.where('action', 'like', '%export%') },
  crm: { label: 'Inquiries and contacts', where: (q) => q.where('action', 'like', 'crm\\_%') },
  data: { label: 'Data Tables', where: (q) => q.where('action', 'like', 'data\\_%') },
  site: { label: 'Pages, posts and photos', where: (q) => q.where((w) => w.where('action', 'like', 'cms\\_%').orWhere('action', 'like', 'media\\_%')) },
  field: { label: 'Field entries', where: (q) => q.where('action', 'like', 'field\\_entry\\_%') },
  views: { label: 'Records opened', where: (q) => q.where('action', 'like', '%\\_viewed') },
  signins: { label: 'Sign-ins', where: (q) => q.where((w) => w.where('action', 'like', 'sign\\_in\\_%').orWhereIn('action', ['recovery_code_used', 'access_reset'])) },
  staff: { label: 'Staff accounts', where: (q) => q.where((w) => w.where('action', 'like', 'staff\\_%').orWhereIn('action', ['sessions_ended', 'field_session_ended'])) },
};

// Plain words for an action code, or the code made readable if it has no label yet.
function label(action) {
  return LABELS[action] || String(action).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

// Shortens a long value for the screen; the CSV gets the same shortened text.
function short(value, max = 80) {
  if (value === null || value === undefined || value === '') return '(empty)';
  const text = String(value).replace(/\s+/g, ' ');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

// Both tables as one, newest first. Filters run on the combined rows.
function baseQuery({ staffId, category, from, to }) {
  // A union needs the same columns in the same order from both tables, so each
  // side fills the columns it does not have with NULL.
  const events = db('staff_audit_events').select(
    db.raw("'event' AS source"), 'staff_audit_event_id AS id', 'created_at AS at', 'staff_user_id', 'action', 'target_type', 'target_key',
    db.raw('details::text AS details'), db.raw('NULL::text AS column_name'), db.raw('NULL::text AS old_value'), db.raw('NULL::text AS new_value'),
  );
  const changes = db('data_changes').select(
    db.raw("'data' AS source"), 'change_id AS id', 'changed_at AS at', 'staff_user_id', db.raw("'data_' || action AS action"), 'table_name AS target_type', 'row_key AS target_key',
    db.raw('NULL::text AS details'), 'column_name', 'old_value', 'new_value',
  );
  const q = db.from(events.unionAll(changes).as('log'));
  if (staffId) q.where('staff_user_id', staffId);
  if (category && CATEGORIES[category]) CATEGORIES[category].where(q);
  if (from) q.where('at', '>=', from);
  // Why: "To" includes the whole of that day.
  if (to) q.where('at', '<', new Date(to.getTime() + 24 * 60 * 60 * 1000));
  return q;
}

// Turn a stored row into what the page and CSV show.
function describe(row, names) {
  // Fails soft: one row with unreadable details must not break the whole page.
  let details = {};
  try {
    details = row.details ? JSON.parse(row.details) : {};
  } catch {
    details = {};
  }
  const who = names.get(row.staff_user_id) || `Staff #${row.staff_user_id}`;
  let record = row.target_key ? `${row.target_type.replace(/_/g, ' ')} ${row.target_key}` : row.target_type.replace(/_/g, ' ');
  if (row.target_type === 'staff_user' && names.has(Number(row.target_key))) record = names.get(Number(row.target_key));
  let more = '';
  if (row.source === 'data') {
    record = `${row.target_type} row ${row.target_key}`;
    if (row.action === 'data_update') more = `${row.column_name}: ${short(row.old_value)} → ${short(row.new_value)}`;
    else if (row.action === 'data_delete') more = `Deleted record: ${short(row.old_value, 120)}`;
    else more = `New record: ${short(row.new_value, 120)}`;
  } else if (details.from && details.to) more = `${details.from} → ${details.to}`;
  else if (details.role) more = `Role: ${details.role}`;
  else if (details.row_count !== undefined) more = `${details.row_count} rows`;
  else if (details.filters) more = `Filters: ${details.filters}`;
  else if (details.device) more = String(details.device); // Which phone signed in or was ended.
  else if (details.changed) more = `${details.name}: changed ${[...new Set(Object.keys(details.changed).map((k) => PROJECT_FIELDS[k] || k.replace(/_/g, ' ')))].join(', ')}`; // Projects and Businesses edits.
  else if (row.target_type === 'project' && details.name) more = String(details.name);
  else if (details.before && details.after) more = Object.keys(details.after).map((k) => `${k.replace(/_/g, ' ')}: ${short(details.before[k])} → ${short(details.after[k])}`).join('; '); // An accepted field correction, in words (people served, not people_served).
  return { at: row.at, who, what: label(row.action), record, more, link: linkFor(row) };
}

// Why: Jump straight to the record when it has a staff page of its own.
function linkFor(row) {
  if (!row.target_key) return null;
  if (row.target_type === 'inquiry') return `/admin/inquiries/${encodeURIComponent(row.target_key)}`;
  if (row.target_type === 'staff_user') return '/admin/users';
  // A deleted project has no page left to open.
  if (row.target_type === 'project' && row.action !== 'project_deleted') return `/admin/projects/${encodeURIComponent(row.target_key)}`;
  return null;
}

// staff_user_id -> name, read once per request, to show names instead of numbers.
async function staffNames() {
  const rows = await db('staff_users').select('staff_user_id', 'full_name');
  return new Map(rows.map((r) => [r.staff_user_id, r.full_name]));
}

module.exports = { LABELS, CATEGORIES, label, baseQuery, describe, staffNames };
