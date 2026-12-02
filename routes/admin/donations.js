// Donations: gifts made on the Give page, and the switch that turns the page
// on. Everyone on staff can see gifts (like the CRM); only admins can change
// the switch, and going live needs a short checklist (see services/donations.js).

const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const donations = require('../../services/donations');

const router = express.Router();

const CHECKLIST = [
  ['account', 'The live Stripe account belongs to the organisation that should receive the money (a US charity or fiscal sponsor if US donors need tax receipts).'],
  ['accounting', "SRCA's accountant has agreed how online gifts are recorded and reported."],
  ['wording', 'The Give page wording about tax deductibility has been checked and is correct.'],
];

router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const [settings, mode, gifts, totals] = await Promise.all([
      donations.settings(),
      donations.mode(),
      db('donations as d').leftJoin('contacts as c', 'c.contact_id', 'd.contact_id')
        .select('d.*', 'c.contact_id as crm_contact').orderBy('d.created_at', 'desc').limit(200),
      db('donations').select('livemode', 'frequency').sum({ cents: 'amount_cents' }).count({ n: 'donation_id' }).groupBy('livemode', 'frequency'),
    ]);
    // Link each matched donor to their newest inquiry in the CRM.
    const contactIds = [...new Set(gifts.map((g) => g.crm_contact).filter(Boolean))];
    const inquiries = contactIds.length ? await db('inquiries').whereIn('contact_id', contactIds).select('contact_id').max({ inquiry_id: 'inquiry_id' }).groupBy('contact_id') : [];
    const inquiryFor = Object.fromEntries(inquiries.map((i) => [i.contact_id, i.inquiry_id]));
    gifts.forEach((g) => { g.inquiry_id = inquiryFor[g.crm_contact] || null; });
    const chosen = settings.donations_mode ? settings.donations_mode.value : 'off';
    res.set('Cache-Control', 'no-store');
    res.render('admin/donations', {
      title: 'Donations | SRCA staff', description: 'Online gifts and the Give page switch.', noindex: true,
      mode, chosen, keyKind: donations.keyKind(), webhookSet: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      checklist: CHECKLIST, checklistDone: settings.donations_live_checklist ? JSON.parse(settings.donations_live_checklist.value) : null,
      gifts, totals, isAdmin: req.staffUser.role === 'admin',
      notice: { saved: 'Saved.', checklist: 'Tick every item before going live.', keys: 'The server has no live Stripe keys yet. Add them first (see docs/DONATIONS.md).', testkeys: 'The server has no Stripe test keys.' }[req.query.notice] || null,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/mode', staffAuth.requireRole('admin'), async (req, res, next) => {
  try {
    const wanted = ['off', 'test', 'live'].includes(req.body.mode) ? req.body.mode : 'off';
    const staffId = req.staffUser.staff_user_id;
    if (wanted === 'test' && donations.keyKind() !== 'test') return res.redirect('/admin/donations?notice=testkeys');
    if (wanted === 'live') {
      if (donations.keyKind() !== 'live') return res.redirect('/admin/donations?notice=keys');
      const ticked = CHECKLIST.every(([key]) => req.body[`check_${key}`] === 'yes');
      if (!ticked) return res.redirect('/admin/donations?notice=checklist');
      await donations.setSetting('donations_live_checklist', JSON.stringify({ by: req.staffUser.full_name, at: new Date().toISOString() }), staffId);
    }
    await donations.setSetting('donations_mode', wanted, staffId);
    res.redirect('/admin/donations?notice=saved');
  } catch (error) {
    next(error);
  }
});

module.exports = router;
