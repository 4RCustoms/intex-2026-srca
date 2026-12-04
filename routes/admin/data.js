// The Data Tables page: every table in a grid. Every role reads it; only
// admins change, add or delete records. Every change is written to
// data_changes in the same transaction as the change itself, so there is never
// a change without a log line or a log line without a change.
const express = require('express');
const maskContact = require('../../services/maskContact'); // Viewers see contact emails and phones partly hidden.
const reauth = require('../../services/reauth'); // Why: Ask for the password again before a delete.
const crypto = require('node:crypto');
const db = require('../../db/knex');
const { requireRole } = require('../../services/staffAuth');
const dt = require('../../services/dataTables');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.

const router = express.Router();
const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Why: One page shows different controls to different roles, so the role is
// checked per action here as well as on each route.
const LEVEL = { viewer: 1, editor: 2, admin: 3 };
const atLeast = (req, role) => LEVEL[req.staffUser.role] >= LEVEL[role];

// A key from the browser, checked before it reaches a query.
function validKey(table, key) {
  if (typeof key !== 'string') return false;
  return table.generatedKey === 'uuid' ? UUID.test(key) : /^\d{1,9}$/.test(key);
}

// The word shown for a linked record: its name, or "#id" where it has none.
const labelOf = (target, row) => (target.name === 'inquiries' ? `#${row[target.pk]}` : row[dt.LABEL_COLUMNS[target.name]]);

// { column name: { key: label } } for the link columns of these rows.
async function linkLabels(table, rows) {
  const labels = {};
  for (const col of table.columns.filter((x) => x.kind === 'link')) {
    const ids = [...new Set(rows.map((r) => r[col.name]).filter((v) => v !== null))];
    labels[col.name] = {};
    if (!ids.length) continue;
    const target = dt.getTable(col.table);
    const found = await db(target.name).whereIn(target.pk, ids);
    for (const row of found) labels[col.name][row[target.pk]] = labelOf(target, row);
  }
  return labels;
}

// Every record a link column can point at, for the dropdown when editing.
async function linkOptions(table) {
  const options = {};
  for (const col of table.columns.filter((x) => x.kind === 'link')) {
    const target = dt.getTable(col.table);
    // Why 500: the dropdown is sent with the page, so a large table cannot make it huge.
    const rows = await db(target.name).orderBy(target.pk).limit(500);
    options[col.name] = rows.map((r) => [r[target.pk], labelOf(target, r)]);
  }
  return options;
}

// Draws one cell with the partial the page uses, so an edited cell looks the
// same as a loaded one.
function renderCell(res, table, col, value, labels, canEdit) {
  return new Promise((resolve, reject) => {
    res.render('admin/partials/data-cell', { dt, table, col, value, labels, canEdit }, (err, html) => (err ? reject(err) : resolve(html)));
  });
}

// One line in data_changes. It takes the caller's transaction, so the log line
// and the change are saved together or not at all.
const log = (trx, req, table, key, action, extra) => trx('data_changes').insert({
  table_name: table.name, row_key: key, action, staff_user_id: req.staffUser.staff_user_id, ...extra,
});

// ---- Read ------------------------------------------------------------

router.get('/', requireRole('viewer'), viewAudit.opened((req) => `Data Tables: ${(dt.getTable(req.query.table) || dt.TABLES[0]).name}`), async (req, res, next) => {
  try {
    const table = dt.getTable(req.query.table) || dt.TABLES[0];
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    // Why: The table, sort column and direction come from the address, so each is
    // matched against the known list (services/dataTables.js) and never used as typed.
    const sortCol = dt.column(table, req.query.sort);
    const sort = sortCol && sortCol.kind !== 'longtext' ? sortCol.name : table.pk || table.columns[0].name;
    const dir = req.query.dir === 'desc' ? 'desc' : 'asc';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    let query = db(table.name);
    if (q) {
      // Escape LIKE wildcards so a search for "50%" finds "50%".
      const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      const textCols = table.columns.filter((x) => ['text', 'longtext', 'select'].includes(x.kind));
      query = query.where((b) => {
        textCols.forEach((x) => b.orWhereILike(x.name, pattern));
        if (table.pk && /^\d{1,9}$/.test(q) && !table.generatedKey) b.orWhere(table.pk, Number(q));
      });
    }
    const [{ n }] = await query.clone().count({ n: '*' });
    const total = Number(n);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const current = Math.min(page, pages);
    // The key is a second sort, so rows with equal values keep one order across pages.
    const rows = await query.clone().select(dt.selectList(table))
      .orderBy(sort, dir).orderBy(table.pk || sort).limit(PAGE_SIZE).offset((current - 1) * PAGE_SIZE);

    // Why: Every role may read the tables (Kyle, 3 Dec 2026); changing them needs an admin, as before (services/adminNav.js).
    const canEdit = table.editable && atLeast(req, 'admin');
    const counts = await Promise.all(dt.TABLES.map(async (t) => [t.name, Number((await db(t.name).count({ n: '*' }).first()).n)]));

    res.render('admin/data', {
      title: 'Data Tables | SR&C staff', description: 'Every table in the database, in a grid.', noindex: true,
      // Why: Any table's email and phone columns are partly hidden from viewers here too.
      dt, table, rows: maskContact.rows(req.staffUser.role, rows, { email: 'email', phone: 'phone' }), labels: await linkLabels(table, rows), options: canEdit ? await linkOptions(table) : {},
      counts: Object.fromEntries(counts), q, sort, dir, page: current, pages, pageSize: PAGE_SIZE, total,
      canEdit, canCreate: table.creatable && atLeast(req, 'admin'), canDelete: table.deletable && atLeast(req, 'admin'),
      notice: req.query.added ? 'Record added.' : req.query.deleted ? 'Record deleted.' : '',
    });
  } catch (err) {
    next(err);
  }
});

// ---- Edit one cell (from the grid; answers JSON) ----------------------

// Admins only. The grid sends the CSRF token with each save (checked for every
// POST in app.js), and gets back the cell as the server saved it.
router.post('/cell', requireRole('admin'), async (req, res) => {
  const fail = (status, error) => res.status(status).json({ error });
  try {
    const table = dt.getTable(req.body.table);
    // Table, column and key are each checked against the known list before anything is read.
    if (!table || !table.editable) return fail(400, 'This table cannot be edited.');
    const col = dt.column(table, req.body.column);
    if (!col || ['id', 'time'].includes(col.kind) || col.readOnly) return fail(400, 'This column cannot be edited.');
    if (!validKey(table, req.body.key)) return fail(400, 'That record could not be found.');

    const parsed = dt.parseValue(col, req.body.value);
    if (parsed.error) return fail(422, parsed.error);
    if (col.kind === 'link') {
      const problem = await dt.checkLink(col, parsed.value);
      if (problem) return fail(422, problem);
    }

    const key = req.body.key;
    const outcome = await db.transaction(async (trx) => {
      // Lock the row so two people editing it at once cannot both log the same "old" value.
      const before = await trx(table.name).where({ [table.pk]: key }).forUpdate().first();
      if (!before) return null;
      // Read the old value the way the grid shows it (dates and decimals as text), so
      // the comparison and the log match what the admin saw.
      const [shown] = await trx(table.name).where({ [table.pk]: key }).select(dt.selectList({ columns: [col] }));
      const oldValue = shown[col.name];
      // Nothing changed: no update and no log line.
      if (String(oldValue ?? '') === String(parsed.value ?? '')) return { value: oldValue };
      await trx(table.name).where({ [table.pk]: key }).update({ [col.name]: parsed.value });
      await log(trx, req, table, key, 'update', { column_name: col.name, old_value: oldValue === null ? null : String(oldValue), new_value: parsed.value === null ? null : String(parsed.value) });
      return { value: parsed.value };
    });
    if (!outcome) return fail(404, 'That record no longer exists. Reload the page.');

    const labels = col.kind === 'link' ? await linkLabels({ columns: [col] }, [{ [col.name]: outcome.value }]) : {};
    res.json({ ok: true, value: outcome.value, html: await renderCell(res, table, col, outcome.value, labels, true) });
  } catch (err) {
    console.error(err);
    fail(500, 'The change could not be saved. Try again.');
  }
});

// ---- Add a record -----------------------------------------------------

// Ids and timestamps are set by the database, so the add form never asks for them.
const formColumns = (table) => table.columns.filter((x) => !['id', 'time'].includes(x.kind) && !x.readOnly);

async function newForm(req, res, table, values = {}, errors = {}) {
  res.status(Object.keys(errors).length ? 422 : 200).render('admin/data-new', {
    title: `Add a record to ${table.label} | SR&C staff`, description: 'Add a record.', noindex: true,
    dt, table, fields: formColumns(table), values, errors, options: await linkOptions(table),
  });
}

// The add form, for admins, and only for tables marked creatable.
router.get('/new', requireRole('admin'), async (req, res, next) => {
  try {
    const table = dt.getTable(req.query.table);
    if (!table || !table.creatable) return res.redirect('/admin/data');
    await newForm(req, res, table, Object.fromEntries(formColumns(table).filter((x) => x.default !== undefined).map((x) => [x.name, x.default])));
  } catch (err) {
    next(err);
  }
});

// Saves a new record. Every field is parsed and checked here, because the
// form's own checks can be skipped.
router.post('/new', requireRole('admin'), async (req, res, next) => {
  try {
    const table = dt.getTable(req.body.table);
    if (!table || !table.creatable) return res.redirect('/admin/data');
    const record = {};
    const errors = {};
    for (const col of formColumns(table)) {
      const parsed = dt.parseValue(col, req.body[col.name]);
      if (parsed.error) errors[col.name] = parsed.error;
      else {
        if (col.kind === 'link') {
          const problem = await dt.checkLink(col, parsed.value);
          if (problem) errors[col.name] = problem;
        }
        record[col.name] = parsed.value;
      }
    }
    if (Object.keys(errors).length) return newForm(req, res, table, req.body, errors);

    if (table.generatedKey === 'uuid') record[table.pk] = crypto.randomUUID();
    let key;
    await db.transaction(async (trx) => {
      const [created] = await trx(table.name).insert(record).returning(table.pk);
      key = String(created[table.pk]);
      await log(trx, req, table, key, 'insert', { new_value: JSON.stringify(record) });
    });
    // Redirect after saving so a page refresh cannot add the record twice.
    res.redirect(`/admin/data?table=${table.name}&sort=${table.pk}&dir=desc&added=1`);
  } catch (err) {
    // A duplicate slug is the one mistake a person can make that the checks
    // above cannot see, so say so plainly.
    if (err.code === '23505') {
      const table = dt.getTable(req.body.table);
      return newForm(req, res, table, req.body, { slug: 'Another record already uses this slug. Choose a different one.' });
    }
    next(err);
  }
});

// ---- Delete a record (admins) -----------------------------------------

// The record named by the request, or null after sending the visitor back to the grid.
async function loadForDelete(req, res) {
  const source = req.method === 'POST' ? req.body : req.query;
  const table = dt.getTable(source.table);
  if (!table || !table.deletable || !validKey(table, source.key)) {
    res.redirect('/admin/data');
    return null;
  }
  const row = await db(table.name).where({ [table.pk]: source.key }).first(dt.selectList(table));
  if (!row) {
    res.redirect(`/admin/data?table=${table.name}`);
    return null;
  }
  return { table, row, key: source.key };
}

// The page that shows the record and asks "delete this?". 409 when the
// database refused the delete.
async function confirmPage(res, found, error = '') {
  res.status(error ? 409 : 200).render('admin/data-delete', {
    title: 'Delete a record | SR&C staff', description: 'Confirm deleting a record.', noindex: true,
    dt, ...found, labels: await linkLabels(found.table, [found.row]), error,
  });
}

// Why two steps and a fresh password: a delete cannot be undone from the grid,
// so the admin sees the record first and proves it is still them (services/reauth.js).
router.get('/delete', requireRole('admin'), reauth.requireRecentPassword, async (req, res, next) => {
  try {
    const found = await loadForDelete(req, res);
    if (found) await confirmPage(res, found);
  } catch (err) {
    next(err);
  }
});

// The delete itself. The checks run again here, since the confirm page can be skipped.
router.post('/delete', requireRole('admin'), reauth.requireRecentPassword, async (req, res, next) => {
  let found;
  try {
    found = await loadForDelete(req, res);
    if (!found) return;
    await db.transaction(async (trx) => {
      await trx(found.table.name).where({ [found.table.pk]: found.key }).del();
      // The whole record goes in the log, so a mistake can be put back by hand.
      await log(trx, req, found.table, found.key, 'delete', { old_value: JSON.stringify(found.row) });
    });
    res.redirect(`/admin/data?table=${found.table.name}&deleted=1`);
  } catch (err) {
    // 23503: another record still points at this one.
    if (err.code === '23503' && found) return confirmPage(res, found, 'Other records still point to this one, so it cannot be deleted. Change or delete those first.');
    next(err);
  }
});

module.exports = router;
