// The Give page, the jump to Stripe Checkout, the thank-you page, and the
// webhook Stripe calls when money arrives. See services/giving.js.
//
// Online giving ships switched off. While it is off, /give sends people to
// the inquiry form (what SR&C asked for), no page links here, and the
// webhook address answers "Page not found" like any unused address.

const express = require('express');
const rateLimit = require('express-rate-limit');
const giving = require('../../services/giving');
const results = require('../../services/results');
const givingEstimates = require('../../services/givingEstimates');
const securityHeaders = require('../../services/securityHeaders');

const router = express.Router();

// Where people go while online giving is off: the inquiry form for donors.
const ASK_ABOUT_GIVING = '/contact?type=donor';

// Suggested amounts. Monthly comes first: a steady gift lets SR&C plan a
// school term or a business's costs ahead.
const AMOUNTS = { monthly: [15, 35, 75, 150], once: [50, 100, 250, 1000] };
const DEFAULT = { monthly: 35, once: 100 };

// Stops a script from opening thousands of Checkout pages. The thank-you
// page shares the limit, because it also asks Stripe a question on each visit.
const stripeLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });

const ERRORS = {
  amount: 'Choose an amount from $5 to $50,000.',
  stripe: 'The payment page could not open. Please try again in a minute.',
};

router.get('/give', async (req, res, next) => {
  try {
    const mode = await giving.mode();
    if (mode === 'off') return res.redirect(302, ASK_ABOUT_GIVING);
    const [facts, headline] = await Promise.all([results.givingFacts(), results.headline()]);
    const frequency = req.query.frequency === 'once' ? 'once' : 'monthly';
    const amount = Number(req.query.amount) || DEFAULT[frequency];
    // Why: This page's form ends on Stripe Checkout, so this one response may
    // send a form there (services/securityHeaders.js).
    securityHeaders.allowStripeCheckout(res);
    res.render('public/give', {
      crumbs: [{ name: 'Get involved', path: '/get-involved' }, { name: 'Give', path: '/give' }],
      title: 'Give | Solomon Rise & Care Association',
      description: 'Give monthly or once to school, clean water, and new jobs in the Solomon Islands through SR&C.',
      // Test mode is a demo, so search engines should not list it.
      noindex: mode !== 'live',
      pageCss: 'give',
      pageJs: 'give',
      mode, facts, headline, amounts: AMOUNTS, frequency, amount,
      // Why worked out here as well as in the browser: the "could help pay
      // for" lines must be in the page for a visitor with scripts off.
      estimate: givingEstimates.estimate(amount, frequency, facts),
      estimateItems: givingEstimates.forPage(),
      estimateSources: givingEstimates.ITEMS,
      achSuggest: giving.ACH_SUGGEST_CENTS / 100,
      error: ERRORS[req.query.error] || null,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/give/checkout', stripeLimit, async (req, res, next) => {
  try {
    if ((await giving.mode()) === 'off') return res.redirect(303, ASK_ABOUT_GIVING);
    const frequency = req.body.frequency === 'once' ? 'once' : 'monthly';
    const cents = giving.cleanAmount(req.body.custom_amount || req.body.amount);
    if (!cents) return res.redirect(303, `/give?frequency=${frequency}&error=amount`);
    try {
      const url = await giving.createCheckout({ cents, frequency, siteUrl: res.locals.siteUrl });
      res.redirect(303, url);
    } catch (error) {
      console.error('Stripe Checkout failed:', error.message);
      res.redirect(303, `/give?frequency=${frequency}&amount=${cents / 100}&error=stripe`);
    }
  } catch (error) {
    next(error);
  }
});

router.get('/give/thanks', stripeLimit, async (req, res, next) => {
  try {
    const id = String(req.query.session_id || '');
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id) || !giving.configured()) return res.redirect('/give');
    // Recording here as well as in the webhook means a gift shows in admin
    // even before the webhook is set up. Both use Stripe's id, so no doubles.
    let session;
    try {
      ({ session } = await giving.recordSession(id));
    } catch (error) {
      // An old or made-up link: Stripe has no such session.
      if (error.invalidRequest) return res.redirect('/give');
      throw error;
    }
    const details = session.customer_details || {};
    res.render('public/give-thanks', {
      title: 'Thank you | Solomon Rise & Care Association',
      description: 'Thank you for your gift to SR&C.',
      noindex: true,
      pageCss: 'give',
      amount: (session.amount_total || 0) / 100,
      monthly: session.mode === 'subscription',
      // A bank transfer takes a few days; until then the gift is not "paid".
      processing: session.mode === 'payment' && session.payment_status !== 'paid',
      firstName: String(details.name || '').split(' ')[0],
      testMode: !session.livemode,
    });
  } catch (error) {
    next(error);
  }
});

// Stripe needs the exact bytes it signed, so this route reads the raw body.
router.post('/stripe/webhook', (req, res, next) => {
  // Why: With no Stripe key and signing secret (production today) this is not
  // a real address, so it falls through to the normal "Page not found".
  if (!giving.webhookReady()) return next();
  express.raw({ type: 'application/json', limit: '1mb' })(req, res, async (parseError) => {
    if (parseError) return res.status(400).send('Webhook error');
    try {
      const type = await giving.handleWebhook(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.get('stripe-signature'));
      res.json({ received: type });
    } catch (error) {
      // A bad signature is a 400; Stripe retries anything else later.
      console.error('Stripe webhook:', error.message);
      res.status(error.badSignature ? 400 : 500).send('Webhook error');
    }
  });
});

module.exports = router;
