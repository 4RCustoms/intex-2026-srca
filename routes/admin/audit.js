// Audit Log: who changed, published, approved, deleted or exported what, and
// when. Every role reads it (Kyle, 3 Dec 2026); only admins download the CSV.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.
const auditLog = require('../../services/auditLog');
const reauth = require('../../services/reauth');

const router = express.Router();
const admin = staffAuth.requireRole('admin');
const PAGE_SIZE = 100;
// Why: Keeps one download to a size a spreadsheet opens comfortably.
const EXPORT_LIMIT = 20000;

// A YYYY-MM-DD date from the address, or null. Anything else is ignored, not an error.
function dateParam(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Why: Accept only known values, so the query never uses raw input.
function readFilters(query) {
  const staffId = Number(query.who);
  return {
    staffId: Number.isInteger(staffId) && staffId > 0 ? staffId : null,
    category: auditLog.CATEGORIES[query.what] ? query.what : null,
    from: dateParam(query.from),
    to: dateParam(query.to),
    raw: {
      who: Number.isInteger(staffId) && staffId > 0 ? String(staffId) : '',
      what: auditLog.CATEGORIES[query.what] ? query.what : '',
      from: dateParam(query.from) ? query.from : '',
      to: dateParam(query.to) ? query.to : '',
    },
  };
}

// One CSV cell: quoted, with quotes doubled. See the formula note inside.
function csvCell(value) {
  const text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
  // Why: A cell starting with = + - or @ could run as a formula in a spreadsheet.
  const safe = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

// The Audit log tab: one page of 100 entries, newest first, with the filters applied.
// Mounted at /admin/security/audit (routes/admin/index.js); every role.
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Audit log'), async (req, res, next) => {
  try {
    const filters = readFilters(req.query);
    const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
    const [rows, total, names, staff] = await Promise.all([
      auditLog.baseQuery(filters).orderBy([{ column: 'at', order: 'desc' }, { column: 'id', order: 'desc' }]).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
      auditLog.baseQuery(filters).count({ n: '*' }).first(),
      auditLog.staffNames(),
      db('staff_users').select('staff_user_id', 'full_name').orderBy('full_name'),
    ]);
    const count = Number(total.n);
    const params = new URLSearchParams(Object.entries(filters.raw).filter(([, v]) => v));
    res.render('admin/audit', {
      title: 'Audit log | Security | SR&C staff',
      description: 'Who changed or exported what, and when.',
      noindex: true,
      entries: rows.map((row) => auditLog.describe(row, names)),
      staff,
      categories: auditLog.CATEGORIES,
      filters: filters.raw,
      count,
      page,
      pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
      query: params.toString(),
    });
  } catch (err) {
    next(err);
  }
});

// Why: Like the inquiries export, a download of staff activity asks for the password again after 10 minutes (#66).
router.get('/export.csv', admin, reauth.requireRecentPassword, async (req, res, next) => {
  try {
    const filters = readFilters(req.query);
    const [rows, names] = await Promise.all([
      auditLog.baseQuery(filters).orderBy([{ column: 'at', order: 'desc' }, { column: 'id', order: 'desc' }]).limit(EXPORT_LIMIT),
      auditLog.staffNames(),
    ]);
    const filterText = Object.entries(filters.raw).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(', ');
    // Why: Downloading the log is itself recorded, before the file is sent.
    await db('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'audit_log_export', target_type: 'audit_log', details: JSON.stringify({ row_count: rows.length, filters: filterText || 'none' }) });
    const lines = [['When (UTC)', 'Who', 'What', 'Record', 'Details'].map(csvCell).join(',')];
    rows.forEach((row) => {
      const e = auditLog.describe(row, names);
      lines.push([e.at, e.who, e.what, e.record, e.more].map(csvCell).join(','));
    });
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'text/csv; charset=utf-8').attachment('srca-audit-log.csv').send(`﻿${lines.join('\r\n')}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
