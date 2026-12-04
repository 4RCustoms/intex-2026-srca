// Giving (/admin/giving; every role reads it, admins change it): whether online giving is on, what it
// takes to turn it on, the switch, and the gifts made on the Give page.
// Only admins change the switch, because it decides whether the public site takes money (see services/giving.js).

const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const reauth = require('../../services/reauth');
const giving = require('../../services/giving');

const router = express.Router();
const admin = staffAuth.requireRole('admin');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.

// What an admin confirms before real gifts are taken. Each line is a check a
// person makes outside this site; the site cannot make it for them.
const CHECKLIST = [
  ['account', 'The live Stripe account belongs to the organisation that should receive the money.'],
  ['accounting', "SR&C's accountant has agreed how online gifts are recorded and reported."],
  ['wording', 'SR&C has taken advice on receipts and tax for givers in other countries, and the Give page wording matches it.'],
];

const NOTICES = { saved: 'Saved.' };
const ERRORS = {
  mode: 'Choose Off, Test or Live.',
  testkeys: 'Test needs a Stripe test key on the server. Nothing was changed.',
  livekeys: 'Live needs a live Stripe key on the server. Nothing was changed.',
  checklist: 'Tick all three checks before choosing Live. Nothing was changed.',
};

// The Giving page. Every role may read it, and opening it is recorded (services/viewAudit.js).
// Totals are grouped by livemode, so test gifts are never added to real money.
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Giving'), async (req, res, next) => {
  try {
    const [settings, mode, gifts, totals] = await Promise.all([
      giving.settings(),
      giving.mode(),
      // Why: The list stops at the newest 200 so the page stays quick. The totals on the next line are counted from every gift, not from this list.
      db('online_gifts as g').leftJoin('contacts as c', 'c.contact_id', 'g.contact_id')
        .select('g.*', 'c.contact_id as crm_contact').orderBy('g.created_at', 'desc').limit(200),
      db('online_gifts').select('livemode', 'frequency').sum({ cents: 'amount_cents' }).count({ n: 'online_gift_id' }).groupBy('livemode', 'frequency').orderBy(['livemode', 'frequency']),
    ]);
    // Link each matched giver to their newest inquiry in the CRM.
    const contactIds = [...new Set(gifts.map((g) => g.crm_contact).filter(Boolean))];
    const inquiries = contactIds.length ? await db('inquiries').whereIn('contact_id', contactIds).select('contact_id').max({ inquiry_id: 'inquiry_id' }).groupBy('contact_id') : [];
    const inquiryFor = Object.fromEntries(inquiries.map((i) => [i.contact_id, i.inquiry_id]));
    gifts.forEach((g) => { g.inquiry_id = inquiryFor[g.crm_contact] || null; });
    // Why: The page shows givers' details, so no browser or proxy may keep a copy.
    res.set('Cache-Control', 'no-store');
    res.render('admin/giving', {
      title: 'Giving | SR&C staff', description: 'Online giving: the Give page switch and gifts made through it.', noindex: true,
      mode,
      // Why: With nothing saved yet the switch shows Off, the safe default.
      chosen: settings.giving_mode ? settings.giving_mode.value : 'off',
      // Why: Only whether each setting is there, never its value.
      keyKind: giving.keyKind(), keySet: Boolean(process.env.STRIPE_SECRET_KEY), webhookSet: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      checklist: CHECKLIST,
      checklistDone: settings.giving_live_checklist ? JSON.parse(settings.giving_live_checklist.value) : null,
      gifts, totals,
      notice: NOTICES[req.query.notice] || null,
      error: ERRORS[req.query.error] || null,
    });
  } catch (error) {
    next(error);
  }
});

// Changing the mode asks for the admin's password again (reauth), like other
// sensitive actions, and is written to the audit log.
router.post('/mode', admin, reauth.requireRecentPassword, async (req, res, next) => {
  try {
    const wanted = req.body.mode;
    // Why: A mode that does not match the server's key would be treated as off (services/giving.js).
    // Refusing it here tells the admin what is missing instead of saving a choice that does nothing.
    if (!['off', 'test', 'live'].includes(wanted)) return res.redirect('/admin/giving?error=mode');
    if (wanted === 'test' && giving.keyKind() !== 'test') return res.redirect('/admin/giving?error=testkeys');
    if (wanted === 'live') {
      if (giving.keyKind() !== 'live') return res.redirect('/admin/giving?error=livekeys');
      if (!CHECKLIST.every(([key]) => req.body[`check_${key}`] === 'yes')) return res.redirect('/admin/giving?error=checklist');
    }
    await giving.chooseMode(wanted, req.staffUser);
    res.redirect('/admin/giving?notice=saved');
  } catch (error) {
    next(error);
  }
});

module.exports = router;
