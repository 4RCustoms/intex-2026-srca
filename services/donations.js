// Online gifts through Stripe Checkout. Donors pay on Stripe's own page, so
// card and bank details never touch this site.
//
// The Give page has three modes, set by an admin in /admin/donations:
//   off   the default. /give sends people to the inquiry form, as before.
//   test  Stripe test keys; a banner says no real money moves. For demos.
//   live  needs live keys AND an admin's checklist (US entity, receipts),
//         because gifts to a Solomon Islands charity are not US tax-deductible.
// A mode that does not match the keys on the server is treated as off, so a
// test key can never take real money and a live key is never used by accident.

const Stripe = require('stripe');
const db = require('../db/knex');
const { SBD_PER_USD } = require('./results');

const MIN_CENTS = 500; // $5: below this, card fees eat most of the gift
const MAX_CENTS = 5000000; // $50,000
const ACH_SUGGEST_CENTS = 100000; // from $1,000, suggest paying by bank

let client = null;
function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  client = client || new (Stripe.default || Stripe)(process.env.STRIPE_SECRET_KEY);
  return client;
}

// Which kind of key the server holds: 'live', 'test' or null.
function keyKind() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) return 'live';
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return 'test';
  return null;
}

// Settings are read on every Give page view, so keep them for 30 seconds.
// With two servers, a change in admin reaches both within that time.
let cache = { at: 0, values: null };
async function settings() {
  if (cache.values && Date.now() - cache.at < 30000) return cache.values;
  const rows = await db('site_settings').whereIn('key', ['donations_mode', 'donations_live_checklist']).select('key', 'value', 'updated_at');
  const values = Object.fromEntries(rows.map((r) => [r.key, r]));
  cache = { at: Date.now(), values };
  return values;
}

async function setSetting(key, value, staffId) {
  await db('site_settings').insert({ key, value, updated_by: staffId, updated_at: db.fn.now() }).onConflict('key').merge();
  cache = { at: 0, values: null };
}

// The mode the site actually runs in, after checking the keys.
async function mode() {
  const s = await settings();
  const chosen = (s.donations_mode && s.donations_mode.value) || 'off';
  if (chosen === 'test' && keyKind() === 'test') return 'test';
  if (chosen === 'live' && keyKind() === 'live' && s.donations_live_checklist) return 'live';
  return 'off';
}

// What a gift does, worked out from SRCA's approved field reports, the same
// data the public results use. Every figure on the Give page comes from here;
// nothing is typed in. Returns null for a figure without enough data.
async function impactFacts() {
  // Tuition: total paid divided by students reported in the same reports,
  // so it is the average cost of one student's term.
  const school = await db('field_entries')
    .where({ review_status: 'approved', entry_type: 'school_report' })
    .whereNotNull('tuition_paid').where('students_enrolled', '>', 0)
    .sum({ tuition: 'tuition_paid', students: 'students_enrolled' })
    .first();
  const termUsd = school.students ? Number(school.tuition) / Number(school.students) / SBD_PER_USD : null;

  // Businesses not yet covering their costs: how much a month is missing,
  // from each one's latest approved report.
  const latest = await db('field_entries as e')
    .join('projects as p', 'p.project_id', 'e.project_id')
    .distinctOn('e.project_id')
    .where({ 'e.review_status': 'approved', 'e.entry_type': 'business_metrics' })
    .select('p.name', 'e.monthly_revenue', 'e.monthly_costs')
    .orderBy([{ column: 'e.project_id' }, { column: 'e.entry_date', order: 'desc' }]);
  const gaps = latest
    .map((b) => ({ name: b.name, gapUsd: (Number(b.monthly_costs) - Number(b.monthly_revenue)) / SBD_PER_USD }))
    .filter((b) => b.gapUsd > 0)
    .sort((a, b) => a.gapUsd - b.gapUsd);

  return {
    termUsd: termUsd ? Math.round(termUsd * 100) / 100 : null,
    smallestGap: gaps[0] ? { name: gaps[0].name, gapUsd: Math.round(gaps[0].gapUsd) } : null,
    businessesShort: gaps.length,
    totalGapUsd: Math.round(gaps.reduce((sum, b) => sum + b.gapUsd, 0)),
    rate: SBD_PER_USD,
  };
}

function cleanAmount(value) {
  const dollars = Number(String(value || '').replace(/[$,\s]/g, ''));
  if (!Number.isFinite(dollars)) return null;
  const cents = Math.round(dollars * 100);
  return cents >= MIN_CENTS && cents <= MAX_CENTS ? cents : null;
}

// Starts a Stripe Checkout page for one gift and returns its address.
async function createCheckout({ cents, frequency, siteUrl }) {
  const monthly = frequency === 'monthly';
  const params = {
    mode: monthly ? 'subscription' : 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'usd',
        unit_amount: cents,
        product_data: { name: monthly ? 'Monthly gift to Solomon Rise & Care Association' : 'Gift to Solomon Rise & Care Association' },
        ...(monthly ? { recurring: { interval: 'month' } } : {}),
      },
    }],
    // Bank transfer (ACH) costs SRCA far less than a card on a large gift.
    // Stripe verifies the bank instantly with Financial Connections. Cards
    // include Apple Pay and Google Pay.
    allowed_payment_method_types: ['card', 'us_bank_account'],
    success_url: `${siteUrl}/give/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/give?amount=${cents / 100}&frequency=${frequency}`,
    metadata: { source: 'srca-give-page', frequency },
  };
  if (monthly) {
    // Lets each month's invoice be traced back to the Give page.
    params.subscription_data = { metadata: { source: 'srca-give-page' } };
  } else {
    params.submit_type = 'donate';
    params.customer_creation = 'always';
  }
  const session = await stripe().checkout.sessions.create(params);
  return session.url;
}

// Saves a gift once. Every caller passes Stripe's own id, so the webhook and
// the thank-you page can both call this safely.
async function record(row) {
  const contact = row.donor_email
    ? await db('contacts').whereRaw('lower(email) = ?', [row.donor_email.toLowerCase()]).first('contact_id')
    : null;
  await db('donations').insert({ ...row, contact_id: contact ? contact.contact_id : null }).onConflict('stripe_ref').ignore();
}

// A finished Checkout. One-time gifts are recorded here once the money is
// in; a bank transfer is "processing" for a few days first. Monthly gifts are
// recorded per paid invoice (recordInvoice), including the first month.
async function recordSession(sessionOrId) {
  const session = typeof sessionOrId === 'string'
    ? await stripe().checkout.sessions.retrieve(sessionOrId, { expand: ['payment_intent.payment_method', 'invoice'] })
    : sessionOrId;
  if (session.metadata?.source !== 'srca-give-page') return { session, recorded: false };

  if (session.mode === 'subscription') {
    const invoice = typeof session.invoice === 'string' ? await stripe().invoices.retrieve(session.invoice) : session.invoice;
    if (invoice && invoice.status === 'paid') await recordInvoice(invoice, session);
    return { session, recorded: Boolean(invoice && invoice.status === 'paid') };
  }

  if (session.payment_status !== 'paid') return { session, recorded: false };
  let pi = session.payment_intent;
  if (typeof pi === 'string') pi = await stripe().paymentIntents.retrieve(pi, { expand: ['payment_method'] });
  await record({
    stripe_ref: pi.id,
    stripe_session_id: session.id,
    frequency: 'once',
    amount_cents: session.amount_total,
    currency: session.currency,
    payment_method: pi.payment_method?.type || null,
    donor_name: session.customer_details?.name?.slice(0, 120) || null,
    donor_email: session.customer_details?.email?.slice(0, 254) || null,
    livemode: session.livemode,
  });
  return { session, recorded: true };
}

// One paid month of a monthly gift.
async function recordInvoice(invoice, session) {
  const subscription = invoice.parent?.subscription_details?.subscription || invoice.subscription || null;
  if (!subscription && !session) return;
  // Only gifts started on the Give page; the account may have other billing.
  if (!session) {
    const sub = await stripe().subscriptions.retrieve(typeof subscription === 'string' ? subscription : subscription.id);
    if (sub.metadata?.source !== 'srca-give-page' && !(await fromGivePage(sub.id))) return;
  }
  await record({
    stripe_ref: invoice.id,
    stripe_session_id: session ? session.id : null,
    stripe_subscription_id: typeof subscription === 'string' ? subscription : subscription?.id || null,
    frequency: 'monthly',
    amount_cents: invoice.amount_paid,
    currency: invoice.currency,
    donor_name: (invoice.customer_name || session?.customer_details?.name || '').slice(0, 120) || null,
    donor_email: (invoice.customer_email || session?.customer_details?.email || '').slice(0, 254) || null,
    livemode: invoice.livemode,
  });
}

// A subscription started on the Give page has a donations row already (the
// first month), or a Checkout session with our metadata.
async function fromGivePage(subscriptionId) {
  if (await db('donations').where({ stripe_subscription_id: subscriptionId }).first('donation_id')) return true;
  const sessions = await stripe().checkout.sessions.list({ subscription: subscriptionId, limit: 1 });
  return sessions.data[0]?.metadata?.source === 'srca-give-page';
}

// Stripe's notifications. Signed with STRIPE_WEBHOOK_SECRET so nobody else
// can post a fake gift.
async function handleWebhook(rawBody, signature) {
  const event = stripe().webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  const obj = event.data.object;
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    await recordSession(obj.id);
  } else if (event.type === 'invoice.paid') {
    await recordInvoice(obj, null);
  }
  return event.type;
}

module.exports = {
  ACH_SUGGEST_CENTS, MIN_CENTS, MAX_CENTS,
  keyKind, mode, settings, setSetting, impactFacts, cleanAmount, createCheckout, recordSession, handleWebhook,
  configured: () => Boolean(stripe()),
};
