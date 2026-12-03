// People: Emails (/admin/emails). What the site tried to send for SR&C and
// whether it went (the email_log table, written by services/email.js), and
// the wording of the two automatic messages. Every role reads it (Kyle, 3 Dec 2026); only admins
// change the wording.
// No message text is stored, so there is none to show and nothing to send
// again from here; a reply that failed is sent again from its inquiry.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const email = require('../../services/email');
const impact = require('../../services/impactReport');

const router = express.Router();
const admin = staffAuth.requireRole('admin');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.
// Why: The log gets a row for every email, so the list is read 100 rows at a time.
const PAGE_SIZE = 100;
const RESULTS = { sent: 'Sent', not_sent: 'Not sent' };
const WORDING_MAX = 2000;
const NOTICES = { saved: 'Wording saved.', standard: 'Standard wording is back in use.' };

// Why: Accept only known values, so the query never uses raw input.
function readFilters(query) {
  const period = impact.readPeriod({ from: query.from, to: query.to });
  return { kind: email.KINDS[query.kind] ? query.kind : '', result: RESULTS[query.result] ? query.result : '', from: period.raw.from, to: period.raw.to };
}

// The list of emails. Every role may read it, and each opening is recorded,
// because the rows show people's addresses.
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Emails'), async (req, res, next) => {
  try {
    const f = readFilters(req.query);
    // Built fresh on each call, so the rows and the count use exactly the same filters.
    const base = () => {
      const q = db('email_log as m');
      if (f.kind) q.where('m.kind', f.kind);
      if (f.result) q.where('m.status', f.result);
      if (f.from) q.where('m.created_at', '>=', `${f.from}T00:00:00Z`);
      // Why: The "to" day counts in full, so the query stops just before the
      // start of the next day.
      if (f.to) q.where('m.created_at', '<', new Date(new Date(`${f.to}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000));
      return q;
    };
    // Why: The page number comes from the address bar, so it is kept between 1
    // and 1000 before it reaches the query.
    const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
    const [rows, total] = await Promise.all([
      // Why two sort columns: emails logged at the same moment keep a fixed
      // order, so no row is repeated or skipped between pages.
      base().select('m.*').orderBy([{ column: 'm.created_at', order: 'desc' }, { column: 'm.email_log_id', order: 'desc' }]).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
      base().count({ n: 'm.email_log_id' }).first(),
    ]);
    const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    const count = Number(total.n);
    // Why: The page shows people's addresses, so no browser or proxy may keep a copy.
    res.set('Cache-Control', 'no-store');
    res.render('admin/emails', {
      title: 'Emails | SR&C staff', description: 'Emails the site sent, and whether they went.', noindex: true,
      tab: 'list', emails: rows, kinds: email.KINDS, results: RESULTS, filters: f, query, count, page, pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
      switchedOn: email.ready(),
    });
  } catch (err) {
    next(err);
  }
});

// The Wording tab: the two automatic messages, each in a box an admin can change.
async function showWording(req, res, { status = 200, error = null, tried = {} } = {}) {
  const current = await email.wording();
  res.status(status).render('admin/emails', {
    title: 'Wording | Emails | SR&C staff', description: 'The wording of the automatic emails.', noindex: true,
    tab: 'wording',
    messages: Object.entries(email.WORDING).map(([name, w]) => ({ name, ...w, text: tried[name] === undefined ? current[name] : tried[name], changed: current[name] !== w.standard, error: error && error.name === name ? error.message : null })),
    notice: NOTICES[req.query.notice] || null, max: WORDING_MAX,
  });
}

// Every role may read the wording. Only the POST below, for admins, changes it.
router.get('/wording', staffAuth.requireRole('viewer'), viewAudit.opened('Emails: wording'), async (req, res, next) => {
  try { await showWording(req, res); } catch (err) { next(err); }
});

// Saves new wording for one message, or goes back to the standard wording.
// Each change is written to the audit log (without the text).
router.post('/wording/:name', admin, async (req, res, next) => {
  try {
    const name = req.params.name;
    // Why hasOwnProperty: a name from the address such as "constructor" must
    // not match something every object has built in.
    const w = Object.prototype.hasOwnProperty.call(email.WORDING, name) ? email.WORDING[name] : null;
    if (!w) return res.status(404).render('public/message', { title: 'Not found', description: 'That message does not exist.', noindex: true, heading: 'Not found', body: 'Go back to Emails and choose a listed message.' });
    const standard = req.body.action === 'standard';
    // Why: Browsers send line ends as \r\n. Storing \n keeps the length count
    // and the comparison with the standard wording right.
    const text = typeof req.body.text === 'string' ? req.body.text.replace(/\r\n/g, '\n').trim() : '';
    if (!standard) {
      // Why: Some messages only work with certain parts in them, such as the
      // link to the inquiry, so those parts cannot be removed.
      const missing = w.required.filter((field) => !text.includes(field));
      const message = !text ? 'Write the message before saving.'
        : text.length > WORDING_MAX ? `Keep the message under ${WORDING_MAX.toLocaleString('en-US')} characters.`
          : missing.length ? `Keep ${missing.join(' and ')} in the message, so the staff member can open the inquiry.` : null;
      if (message) return await showWording(req, res, { status: 422, error: { name, message }, tried: { [name]: text } });
    }
    // Why one transaction: the wording and its audit row are saved together or
    // not at all. With no saved row the site uses the standard wording from
    // code, so going back to standard deletes the row.
    await db.transaction(async (trx) => {
      if (standard || text === w.standard) await trx('site_settings').where({ key: w.key }).del();
      else await trx('site_settings').insert({ key: w.key, value: text, updated_by: req.staffUser.staff_user_id, updated_at: trx.fn.now() }).onConflict('key').merge();
      await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'email_wording_changed', target_type: 'email', target_key: w.label, details: JSON.stringify({ from: 'Earlier wording', to: standard || text === w.standard ? 'Standard wording' : 'New wording' }) });
    });
    res.redirect(`/admin/emails/wording?notice=${standard ? 'standard' : 'saved'}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
