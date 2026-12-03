// The tables staff can see on the Data Tables page, and the rules for each
// column. It is a fixed list on purpose: a table that is not listed here
// (staff accounts, sessions, migrations) can never be shown or changed.
//
// Column kinds decide how a cell looks and how a typed value is checked:
//   id        a key or generated value, never edited
//   text      one line, with a maximum length
//   longtext  several lines
//   int, decimal   numbers, optionally with min and max
//   bool      yes or no
//   select    one of `choices`
//   link      the key of a record in another table (`table`)
//   date      YYYY-MM-DD
//   time      a timestamp set by the database, never edited
const db = require('../db/knex');

const c = (name, kind, extra = {}) => ({ name, kind, ...extra });

const TABLES = [
  {
    name: 'pillars', label: 'Pillars', pk: 'pillar_id', editable: true, creatable: true, deletable: true,
    // Pillar text appears on the public site, so a change here is public.
    note: 'The three areas of work. The summary and goal are shown on the public site.',
    columns: [
      c('pillar_id', 'id'),
      c('slug', 'text', { required: true, maxLength: 40 }),
      c('name', 'text', { required: true, maxLength: 80 }),
      c('summary', 'longtext', { required: true }),
      c('goal', 'longtext', { required: true }),
      c('sort_order', 'int', { required: true, min: 0, max: 1000, default: 0 }),
    ],
  },
  {
    name: 'projects', label: 'Projects', pk: 'project_id', editable: true, creatable: true, deletable: true,
    note: 'Projects and businesses together. Latitude and longitude place them on the impact map.',
    columns: [
      c('project_id', 'id'),
      c('pillar_id', 'link', { required: true, table: 'pillars' }),
      c('slug', 'text', { required: true, maxLength: 80 }),
      c('name', 'text', { required: true, maxLength: 120 }),
      c('kind', 'select', { required: true, choices: ['project', 'business'] }),
      c('description', 'longtext', { required: true }),
      c('province', 'text', { required: true, maxLength: 60 }),
      c('latitude', 'decimal', { min: -90, max: 90 }),
      c('longitude', 'decimal', { min: -180, max: 180 }),
      c('start_date', 'date'),
      c('stage', 'select', { choices: ['possible', 'planned', 'running'] }),
      c('finished_on', 'date'),
      c('is_sample', 'bool', { required: true, default: false }),
    ],
  },
  {
    name: 'field_entries', label: 'Field Entries', pk: 'entry_id', editable: true, creatable: true, deletable: true, generatedKey: 'uuid',
    note: 'What field staff recorded. Review status is changed in the Review Queue, not here.',
    columns: [
      c('entry_id', 'id'),
      c('project_id', 'link', { required: true, table: 'projects' }),
      c('entry_type', 'select', { required: true, choices: ['visit', 'people_served', 'business_metrics', 'story', 'school_report'] }),
      c('entry_date', 'date', { required: true }),
      c('people_served', 'int', { min: 0, max: 1000000 }),
      c('employees', 'int', { min: 0, max: 100000 }),
      c('hours_worked', 'int', { min: 0, max: 1000000 }),
      c('monthly_revenue', 'decimal', { min: 0 }),
      c('monthly_costs', 'decimal', { min: 0 }),
      c('students_enrolled', 'int', { min: 0, max: 1000000 }),
      c('tuition_paid', 'decimal', { min: 0 }),
      c('latitude', 'decimal', { min: -90, max: 90 }),
      c('longitude', 'decimal', { min: -180, max: 180 }),
      c('story_title', 'text', { maxLength: 120 }),
      c('note', 'longtext'),
      c('review_status', 'select', { required: true, choices: ['pending', 'approved', 'rejected'], readOnly: true, default: 'pending' }),
      c('created_at', 'time'),
    ],
  },
  {
    // Only totals reach the public site (services/accountability.js), and the
    // table has no column for a name, so staff cannot type one in by mistake.
    name: 'donations', label: 'Donations', pk: 'donation_id', editable: true, creatable: true, deletable: true,
    note: 'Gifts received. Totals appear on the public Accountability page right away. Do not enter names here; givers are kept in Inquiries.',
    columns: [
      c('donation_id', 'id'),
      c('received_on', 'date', { required: true }),
      c('amount_usd', 'decimal', { required: true, min: 0.01, max: 10000000 }),
      c('source_type', 'select', { required: true, choices: ['individual', 'foundation', 'business', 'government', 'other'] }),
      c('pillar_id', 'link', { table: 'pillars' }),
      c('is_sample', 'bool', { required: true, default: false }),
      c('created_at', 'time'),
    ],
  },
  {
    name: 'university_problems', label: 'University Problems', pk: 'problem_id', editable: true, creatable: true, deletable: true,
    note: 'Open problems on the public University project board.',
    columns: [
      c('problem_id', 'id'),
      c('slug', 'text', { required: true, maxLength: 80 }),
      c('title', 'text', { required: true, maxLength: 160 }),
      c('description', 'longtext', { required: true }),
      c('skills', 'text', { required: true, maxLength: 200 }),
      c('pillar_id', 'link', { required: true, table: 'pillars' }),
      c('project_id', 'link', { table: 'projects' }),
      c('status', 'select', { required: true, choices: ['open', 'team_selected', 'closed'], default: 'open' }),
      c('posted_on', 'date', { required: true }),
      c('is_sample', 'bool', { required: true, default: false }),
    ],
  },
  // University board records are changed in /admin/university, which checks each step and writes the audit log. Read only here.
  { name: 'university_applications', label: 'University Applications', pk: 'application_id', editable: false, note: 'Read only here. Staff work with applications on the University board.', columns: [c('application_id', 'id'), c('problem_id', 'int'), c('team_name', 'text'), c('university', 'text'), c('contact_name', 'text'), c('contact_email', 'text'), c('members', 'longtext'), c('proposal', 'longtext'), c('status', 'select', { choices: ['to_score', 'approved', 'declined', 'withdrawn'] }), c('decision_note', 'longtext'), c('inquiry_id', 'link', { table: 'inquiries' }), c('is_sample', 'bool'), c('created_at', 'time'), c('decided_by', 'int'), c('decided_at', 'time')] },
  { name: 'university_scores', label: 'University Scores', pk: 'score_id', editable: false, note: 'Read only. Each reviewer\'s scores for an application, 1 to 5 on four criteria.', columns: [c('score_id', 'id'), c('application_id', 'int'), c('reviewer_id', 'int'), c('fit_score', 'int'), c('feasibility_score', 'int'), c('skills_score', 'int'), c('cost_score', 'int'), c('comment', 'longtext'), c('created_at', 'time'), c('updated_at', 'time')] },
  { name: 'university_milestones', label: 'University Milestones', pk: 'milestone_id', editable: false, note: 'Read only. Funding stages for approved teams. Amounts are in US cents.', columns: [c('milestone_id', 'id'), c('application_id', 'int'), c('title', 'text'), c('due_on', 'date'), c('amount_cents', 'int'), c('status', 'select', { choices: ['planned', 'report_received', 'released'] }), c('released_by', 'int'), c('released_at', 'time'), c('created_at', 'time')] },
  { name: 'university_progress_reports', label: 'University Progress Reports', pk: 'report_id', editable: false, note: 'Read only. Progress reports recorded against a milestone.', columns: [c('report_id', 'id'), c('milestone_id', 'int'), c('summary', 'longtext'), c('submitted_at', 'time'), c('received_by', 'int')] },
  {
    // The next four hold personal details and are changed through the
    // Inquiries pages, which keep owners, notes and history. Here they can
    // only be read.
    name: 'contacts', label: 'Contacts', pk: 'contact_id', editable: false, note: 'Read only here. Staff work with contacts in Inquiries.',
    columns: [
      c('contact_id', 'id'), c('email', 'text'), c('full_name', 'text'), c('phone', 'text'), c('organization', 'text'),
      c('country', 'text'), c('state_region', 'text'), c('newsletter_opt_in', 'bool'), c('created_at', 'time'),
    ],
  },
  {
    name: 'inquiries', label: 'Inquiries', pk: 'inquiry_id', editable: false, note: 'Read only here. Staff work with inquiries in the Inquiries area.',
    columns: [
      c('inquiry_id', 'id'), c('contact_id', 'link', { table: 'contacts' }),
      c('inquiry_type', 'select', { choices: ['donor', 'funder', 'university', 'business', 'volunteer', 'other'] }),
      c('giving_range', 'text'), c('university_program', 'text'), c('message', 'longtext'), c('consent_to_contact', 'bool'),
      c('source_page', 'text'), c('status', 'select', { choices: ['new', 'contacted', 'in_conversation', 'partner_donor', 'closed'] }),
      c('created_at', 'time'),
    ],
  },
  {
    name: 'inquiry_pillars', label: 'Inquiry Pillars', pk: null, editable: false, note: 'Read only. Which areas of work each inquiry chose.',
    columns: [c('inquiry_id', 'link', { table: 'inquiries' }), c('pillar_id', 'link', { table: 'pillars' })],
  },
  {
    name: 'inquiry_support_types', label: 'Inquiry Support Types', pk: null, editable: false, note: 'Read only. Which kinds of support each inquiry offered.',
    columns: [
      c('inquiry_id', 'link', { table: 'inquiries' }),
      c('support_type', 'select', { choices: ['funding', 'student_projects', 'mentoring', 'expertise', 'in_kind'] }),
    ],
  },
];

const byName = Object.fromEntries(TABLES.map((t) => [t.name, t]));
const getTable = (name) => byName[name] || null;
const column = (table, name) => table.columns.find((col) => col.name === name) || null;

// The column that names a record when another table points at it, so a link
// shows "Education" rather than "1".
const LABEL_COLUMNS = { pillars: 'name', projects: 'name', contacts: 'full_name', inquiries: 'inquiry_id' };

// A value as the database should receive it, or an error message to show.
// `raw` is whatever the browser sent. Links are checked for existence by
// `checkLink`, because that needs the database.
function parseValue(col, raw) {
  const text = raw === undefined || raw === null ? '' : String(raw).trim();
  const label = col.name.replace(/_/g, ' ');

  if (col.kind === 'bool') {
    if (text === 'true' || text === 'false') return { value: text === 'true' };
    return { error: `Choose yes or no for ${label}.` };
  }
  if (text === '') return col.required ? { error: `Enter a value for ${label}.` } : { value: null };

  switch (col.kind) {
    case 'text':
    case 'longtext':
      if (col.maxLength && text.length > col.maxLength) return { error: `${label} can be at most ${col.maxLength} characters.` };
      return { value: text };
    case 'int': {
      if (!/^-?\d+$/.test(text)) return { error: `${label} must be a whole number.` };
      const n = Number(text);
      if (!Number.isSafeInteger(n) || (col.min !== undefined && n < col.min) || (col.max !== undefined && n > col.max)) {
        return { error: `${label} must be between ${col.min ?? 'any'} and ${col.max ?? 'any'}.` };
      }
      return { value: n };
    }
    case 'decimal': {
      if (!/^-?\d+(\.\d+)?$/.test(text)) return { error: `${label} must be a number such as 12.5.` };
      const n = Number(text);
      if ((col.min !== undefined && n < col.min) || (col.max !== undefined && n > col.max)) {
        return { error: `${label} must be between ${col.min ?? 'any'} and ${col.max ?? 'any'}.` };
      }
      return { value: text }; // kept as text so the database keeps every digit
    }
    case 'select':
      return col.choices.includes(text) ? { value: text } : { error: `Choose one of the listed values for ${label}.` };
    case 'date': {
      const d = new Date(`${text}T00:00:00Z`);
      return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text)
        ? { value: text } : { error: `${label} must be a date such as 2026-12-31.` };
    }
    case 'link':
      return /^\d{1,9}$/.test(text) ? { value: Number(text) } : { error: `Choose a record for ${label}.` };
    default:
      return { error: `${label} cannot be edited.` };
  }
}

async function checkLink(col, value) {
  if (value === null) return null;
  const target = getTable(col.table);
  const found = await db(target.name).where({ [target.pk]: value }).first(target.pk);
  return found ? null : `That ${col.table.replace(/s$/, '')} does not exist.`;
}

// The select list for reading a table. Dates and timestamps come back as text
// so a time zone can never move a date by one day, and decimals as text so no
// digit is rounded.
function selectList(table) {
  return table.columns.map((col) => {
    if (col.kind === 'date') return db.raw("to_char(??, 'YYYY-MM-DD') as ??", [col.name, col.name]);
    if (col.kind === 'time') return db.raw("to_char(?? at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as ??", [col.name, col.name]);
    if (col.kind === 'decimal') return db.raw('??::text as ??', [col.name, col.name]);
    return col.name;
  });
}

// One of four tag colours, always the same for the same word.
const tagIndex = (value) => [...String(value)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 4;

// A link column's label for a key, given the lookup built for the page.
const linkText = (labels, col, value) => (labels[col.name] && labels[col.name][value]) || String(value);

module.exports = { TABLES, getTable, column, parseValue, checkLink, selectList, LABEL_COLUMNS, tagIndex, linkText };
