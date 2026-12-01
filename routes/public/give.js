// The Give page, the jump to Stripe Checkout, the thank-you page, and the
// webhook Stripe calls when money arrives. See services/donations.js.

const express = require('express');
const rateLimit = require('express-rate-limit');
const donations = require('../../services/donations');
const results = require('../../services/results');

const router = express.Router();

// Suggested amounts. Monthly comes first: a steady gift lets SRCA plan a
// school term or a business's costs ahead.
const AMOUNTS = { monthly: [15, 35, 75, 150], once: [50, 100, 250, 1000] };
const DEFAULT = { monthly: 35, once: 100 };

// Stops a script from opening thousands of Checkout pages.
const checkoutLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });

router.get('/give', async (req, res, next) => {
  try {
    const mode = await donations.mode();
    if (mode === 'off') return res.redirect(302, '/contact?type=donor');
    const [facts, headline] = await Promise.all([donations.impactFacts(), results.headline()]);
    const frequency = req.query.frequency === 'once' ? 'once' : 'monthly';
    const amount = Number(req.query.amount) || DEFAULT[frequency];
    res.render('public/give', {
      crumbs: [{ name: 'Get involved', path: '/get-involved' }, { name: 'Give', path: '/give' }],
      title: 'Give | Solomon Rise & Care Association',
      description: 'Give monthly or once to school, clean water and new jobs in the Solomon Islands. See what your gift does, worked out from SRCA field reports.',
      // Test mode is a demo, so search engines should not list it.
      noindex: mode !== 'live',
      pageCss: 'give',
      mode, facts, headline, amounts: AMOUNTS, frequency, amount,
      achSuggest: donations.ACH_SUGGEST_CENTS / 100,
      error: req.query.error === 'amount' ? 'Choose an amount from $5 to $50,000.' : req.query.error === 'stripe' ? 'The payment page could not open. Please try again in a minute.' : null,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/give/checkout', checkoutLimit, async (req, res, next) => {
  try {
    if ((await donations.mode()) === 'off') return res.redirect(303, '/contact?type=donor');
    const frequency = req.body.frequency === 'once' ? 'once' : 'monthly';
    const cents = donations.cleanAmount(req.body.custom_amount || req.body.amount);
    if (!cents) return res.redirect(303, `/give?frequency=${frequency}&error=amount`);
    try {
      const url = await donations.createCheckout({ cents, frequency, siteUrl: res.locals.siteUrl });
      res.redirect(303, url);
    } catch (error) {
      console.error('Stripe Checkout failed:', error.message);
      res.redirect(303, `/give?frequency=${frequency}&amount=${cents / 100}&error=stripe`);
    }
  } catch (error) {
    next(error);
  }
});

router.get('/give/thanks', async (req, res, next) => {
  try {
    const id = String(req.query.session_id || '');
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id) || !donations.configured()) return res.redirect('/give');
    // Recording here as well as in the webhook means a gift shows in admin
    // even before the webhook is set up. Both use Stripe's id, so no doubles.
    let session;
    try {
      ({ session } = await donations.recordSession(id));
    } catch (error) {
      // An old or made-up link: Stripe has no such session.
      if (error.type === 'StripeInvalidRequestError') return res.redirect('/give');
      throw error;
    }
    const processing = session.mode === 'payment' && session.payment_status !== 'paid';
    res.render('public/give-thanks', {
      title: 'Thank you | Solomon Rise & Care Association',
      description: 'Thank you for your gift to SRCA.',
      noindex: true,
      pageCss: 'give',
      amount: (session.amount_total || 0) / 100,
      monthly: session.mode === 'subscription',
      processing,
      firstName: (session.customer_details?.name || '').split(' ')[0],
      testMode: !session.livemode,
    });
  } catch (error) {
    next(error);
  }
});

// Stripe needs the exact bytes it signed, so this route reads the raw body.
router.post('/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
  if (!donations.configured() || !process.env.STRIPE_WEBHOOK_SECRET) return res.sendStatus(404);
  try {
    const type = await donations.handleWebhook(req.body, req.get('stripe-signature'));
    res.json({ received: type });
  } catch (error) {
    // A bad signature is a 400; Stripe retries anything else later.
    console.error('Stripe webhook:', error.message);
    res.status(error.type === 'StripeSignatureVerificationError' ? 400 : 500).send('Webhook error');
  }
});

module.exports = router;
