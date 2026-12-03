// Online giving through Stripe Checkout. Donors pay on Stripe's own page, so
// card and bank details never reach this site. See docs/DONATIONS.md.
//
// The Give page has three modes:
//   off   the default. /give sends people to the inquiry form, as before.
//   test  Stripe test keys; the page says no real money moves. For demos.
//   live  real gifts. Needs a live key AND an admin's checklist.
// Two things must both be true before the page is on: the server holds a
// Stripe key (STRIPE_SECRET_KEY), and an admin chose the matching mode on the
// Giving screen. A mode that does not match the key is treated as off, so a
// test key can never take real money and a live key is never used by accident.
//
// Why no `stripe` npm package: the site needs six Stripe calls and one
// signature check. Node's own fetch and crypto do both, as the Gemini calls
// already do (services/publicChatbot.js), so nothing new is installed.

const crypto = require('node:crypto');
const db = require('../db/knex');

const API = 'https://api.stripe.com/v1';
// Why: Stripe changes field names between API versions. Naming one keeps the
// answers the same whatever the account's default is. This is the version the
// first build of this feature was tested with on 1 Dec 2026.
const API_VERSION = '2026-11-18.endive';

const MIN_CENTS = 500; // $5: below this, card fees eat most of the gift
const MAX_CENTS = 5000000; // $50,000
const ACH_SUGGEST_CENTS = 100000; // from $1,000, suggest paying by bank
// Marks Checkout pages opened by the Give page, so other billing on the same
// Stripe account is never recorded as a gift.
const SOURCE = 'srca-give-page';
// Stripe signs each notification with the time it was sent. Older than five
// minutes is refused, so a captured notification cannot be sent again later.
const WEBHOOK_MAX_AGE_SECONDS = 300;

// Which kind of key the server holds: 'live', 'test' or null (none, or not a
// Stripe secret key).
function keyKind() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  // sk_ is a secret key and rk_ a restricted key. Both work here. The word after it says live or test.
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) return 'live';
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return 'test';
  return null;
}

// Settings are read on every Give page view, so keep them for 30 seconds.
// With two servers, a change in admin reaches both within that time.
let cache = { at: 0, values: null };
async function settings() {
  if (cache.values && Date.now() - cache.at < 30000) return cache.values;
  const rows = await db('site_settings').whereIn('key', ['giving_mode', 'giving_live_checklist']).select('key', 'value', 'updated_at');
  const values = Object.fromEntries(rows.map((r) => [r.key, r]));
  cache = { at: Date.now(), values };
  return values;
}

// Saves the mode an admin chose on the Giving screen, and writes who changed
// it to the audit log in the same step, so one is never saved without the
// other. Choosing live also saves who confirmed the checklist, and when.
async function chooseMode(wanted, staffUser) {
  const before = (await settings()).giving_mode;
  await db.transaction(async (trx) => {
    // Insert or update in one statement: the setting has no row the first time it is saved.
    const save = (key, value) => trx('site_settings').insert({ key, value, updated_by: staffUser.staff_user_id, updated_at: trx.fn.now() }).onConflict('key').merge();
    if (wanted === 'live') await save('giving_live_checklist', JSON.stringify({ by: staffUser.full_name, at: new Date().toISOString() }));
    await save('giving_mode', wanted);
    await trx('staff_audit_events').insert({
      staff_user_id: staffUser.staff_user_id, action: 'giving_mode_changed', target_type: 'site_setting', target_key: 'giving_mode',
      details: JSON.stringify({ from: before ? before.value : 'off', to: wanted }),
    });
  });
  // Why: Drop the kept copy, so this server shows the new mode on the next page
  // view and not up to 30 seconds later.
  cache = { at: 0, values: null };
}

// The mode the site really runs in, after checking the key.
async function mode() {
  const kind = keyKind();
  // Why: Without a Stripe key the answer is off and no table is read. That is
  // production today, and it keeps every page working in the minutes between
  // a deploy and its migration, when site_settings does not exist yet.
  if (!kind) return 'off';
  const s = await settings();
  const chosen = s.giving_mode ? s.giving_mode.value : 'off';
  if (chosen === 'test' && kind === 'test') return 'test';
  // Why: Live also needs the saved checklist, so real money is never taken on
  // the mode value alone.
  if (chosen === 'live' && kind === 'live' && s.giving_live_checklist) return 'live';
  return 'off';
}

// Turns what the donor typed ("$1,000", "25") into whole cents, or null when
// it is not a number or is outside the limits. Checked here on the server,
// because the browser's own checks can be skipped. Why cents: whole numbers
// have no rounding errors, and Stripe takes amounts in cents.
function cleanAmount(value) {
  const dollars = Number(String(value || '').replace(/[$,\s]/g, ''));
  if (!Number.isFinite(dollars)) return null;
  const cents = Math.round(dollars * 100);
  return cents >= MIN_CENTS && cents <= MAX_CENTS ? cents : null;
}

// Stripe's API takes form fields, not JSON. A nested value is written the way
// Stripe documents it: line_items[0][price_data][currency]=usd.
function formFields(value, prefix = '', out = new URLSearchParams()) {
  for (const [key, item] of Object.entries(value)) {
    const name = prefix ? `${prefix}[${key}]` : key;
    if (item !== null && typeof item === 'object') formFields(item, name, out);
    else out.append(name, String(item));
  }
  return out;
}

// One call to Stripe. Throws an Error with Stripe's message when Stripe
// refuses; `invalidRequest` is true when Stripe says the request itself was
// wrong (for example, no such Checkout session).
async function stripe(method, path, params) {
  const query = params ? formFields(params).toString() : '';
  const response = await fetch(`${API}${path}${method === 'GET' && query ? `?${query}` : ''}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'Stripe-Version': API_VERSION,
      ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: method === 'POST' ? query : undefined,
    // Why: A donor is waiting on this page, so do not hang if Stripe is slow.
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json();
  if (!response.ok) {
    const error = new Error((body.error && body.error.message) || `Stripe answered ${response.status}`);
    error.invalidRequest = Boolean(body.error && body.error.type === 'invalid_request_error');
    throw error;
  }
  return body;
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
    // Bank transfer (ACH) costs SR&C far less than a card on a large gift.
    // Cards include Apple Pay and Google Pay.
    allowed_payment_method_types: ['card', 'us_bank_account'],
    success_url: `${siteUrl}/give/thanks?session_id={CHECKOUT_SESSION_ID}`,
    // Why: A donor who backs out of Stripe returns to the Give page with the
    // same amount and frequency still chosen.
    cancel_url: `${siteUrl}/give?amount=${cents / 100}&frequency=${frequency}`,
    metadata: { source: SOURCE, frequency },
  };
  if (monthly) {
    // Lets each month's invoice be traced back to the Give page.
    params.subscription_data = { metadata: { source: SOURCE } };
  } else {
    // Why: Stripe's button then reads "Donate", not "Pay".
    params.submit_type = 'donate';
    params.customer_creation = 'always';
  }
  const session = await stripe('POST', '/checkout/sessions', params);
  return session.url;
}

// Saves a gift once. Every caller passes Stripe's own id, so the webhook and
// the thank-you page can both call this safely.
async function record(row) {
  // Why: A giver is linked to a CRM contact with the same email, but no new
  // contact is made: the CRM needs a country and other fields the payment page
  // does not ask for.
  const contact = row.donor_email
    ? await db('contacts').whereRaw('lower(email) = ?', [row.donor_email.toLowerCase()]).first('contact_id')
    : null;
  // Why ignore on conflict: stripe_ref is unique, so saving the same payment a
  // second time does nothing and a gift is never counted twice.
  await db('online_gifts').insert({ ...row, contact_id: contact ? contact.contact_id : null }).onConflict('stripe_ref').ignore();
}

// A finished Checkout. One-time gifts are recorded here once the money is
// in; a bank transfer is "processing" for a few days first. Monthly gifts are
// recorded per paid invoice (recordInvoice), including the first month.
async function recordSession(sessionId) {
  const session = await stripe('GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`, { expand: ['payment_intent.payment_method', 'invoice'] });
  // Why: The session id arrives in the thank-you page's address, where anyone
  // can type one. Only a session the Give page opened is recorded.
  if (!session.metadata || session.metadata.source !== SOURCE) return { session, recorded: false };

  if (session.mode === 'subscription') {
    const invoice = typeof session.invoice === 'string' ? await stripe('GET', `/invoices/${encodeURIComponent(session.invoice)}`) : session.invoice;
    const paid = Boolean(invoice && invoice.status === 'paid');
    if (paid) await recordInvoice(invoice, session);
    return { session, recorded: paid };
  }

  if (session.payment_status !== 'paid') return { session, recorded: false };
  let payment = session.payment_intent;
  if (typeof payment === 'string') payment = await stripe('GET', `/payment_intents/${encodeURIComponent(payment)}`, { expand: ['payment_method'] });
  await record({
    stripe_ref: payment.id,
    stripe_session_id: session.id,
    frequency: 'once',
    amount_cents: session.amount_total,
    currency: session.currency,
    payment_method: (payment.payment_method && payment.payment_method.type) || null,
    donor_name: donorText(session.customer_details && session.customer_details.name, 120),
    donor_email: donorText(session.customer_details && session.customer_details.email, 254),
    livemode: session.livemode,
  });
  return { session, recorded: true };
}

// Cut to the column's length; empty becomes null.
function donorText(value, max) {
  return String(value || '').slice(0, max) || null;
}

// One paid month of a monthly gift. `session` is given when the donor has
// just finished Checkout; the webhook for a later month has only the invoice.
async function recordInvoice(invoice, session) {
  // Newer Stripe API versions keep the subscription id under parent and older ones on the invoice, so both are read.
  const linked = (invoice.parent && invoice.parent.subscription_details && invoice.parent.subscription_details.subscription) || invoice.subscription || null;
  const subscriptionId = linked && typeof linked === 'object' ? linked.id : linked;
  // Why: An invoice with no subscription and no Checkout session is not a monthly gift from the Give page.
  if (!subscriptionId && !session) return;
  // Only gifts started on the Give page; the account may have other billing.
  if (!session) {
    const subscription = await stripe('GET', `/subscriptions/${encodeURIComponent(subscriptionId)}`);
    if ((!subscription.metadata || subscription.metadata.source !== SOURCE) && !(await fromGivePage(subscription.id))) return;
  }
  const details = (session && session.customer_details) || {};
  await record({
    stripe_ref: invoice.id,
    stripe_session_id: session ? session.id : null,
    stripe_subscription_id: subscriptionId,
    frequency: 'monthly',
    amount_cents: invoice.amount_paid,
    currency: invoice.currency,
    donor_name: donorText(invoice.customer_name || details.name, 120),
    donor_email: donorText(invoice.customer_email || details.email, 254),
    livemode: invoice.livemode,
  });
}

// A subscription started on the Give page has an online_gifts row already
// (the first month), or a Checkout session with our metadata.
async function fromGivePage(subscriptionId) {
  if (await db('online_gifts').where({ stripe_subscription_id: subscriptionId }).first('online_gift_id')) return true;
  const sessions = await stripe('GET', '/checkout/sessions', { subscription: subscriptionId, limit: 1 });
  return Boolean(sessions.data[0] && sessions.data[0].metadata && sessions.data[0].metadata.source === SOURCE);
}

// Checks that a notification really came from Stripe, then returns it.
// Stripe sends "Stripe-Signature: t=<time>,v1=<signature>", where the
// signature is HMAC-SHA256 of "<time>.<the exact body bytes>" with
// STRIPE_WEBHOOK_SECRET as the key. Anyone without the secret cannot make one.
function verifyWebhook(rawBody, header) {
  const parts = String(header || '').split(',').map((part) => part.trim().split('='));
  const time = (parts.find(([name]) => name === 't') || [])[1];
  const given = parts.filter(([name]) => name === 'v1').map(([, value]) => value);
  const expected = crypto.createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET).update(`${time}.`).update(rawBody).digest('hex');
  // Why timingSafeEqual: a plain === comparison leaks how many characters matched.
  // The length is checked first because timingSafeEqual throws when the two lengths differ.
  const signed = /^\d+$/.test(time || '') && given.some((value) => value.length === expected.length && crypto.timingSafeEqual(Buffer.from(value), Buffer.from(expected)));
  if (!signed || Math.abs(Date.now() / 1000 - Number(time)) > WEBHOOK_MAX_AGE_SECONDS) {
    const error = new Error('The Stripe signature did not match.');
    error.badSignature = true;
    throw error;
  }
  // Why: The body is read as JSON only after the signature matched, so unsigned input is never parsed.
  return JSON.parse(rawBody.toString('utf8'));
}

// Stripe's notifications: a finished Checkout, and each paid month.
async function handleWebhook(rawBody, signature) {
  const event = verifyWebhook(rawBody, signature);
  const object = event.data.object;
  // Why async_payment_succeeded: a bank transfer finishes days after Checkout,
  // and this is how Stripe says the money has arrived.
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    await recordSession(object.id);
  } else if (event.type === 'invoice.paid') {
    await recordInvoice(object, null);
  }
  return event.type;
}

module.exports = {
  ACH_SUGGEST_CENTS,
  keyKind, mode, settings, chooseMode, cleanAmount, createCheckout, recordSession, handleWebhook,
  // True when the server holds a usable Stripe key, whatever the mode.
  configured: () => keyKind() !== null,
  // True when notifications from Stripe can be checked. Without the secret the
  // webhook address answers "Page not found" (docs/DONATIONS.md).
  webhookReady: () => keyKind() !== null && Boolean(process.env.STRIPE_WEBHOOK_SECRET),
};
