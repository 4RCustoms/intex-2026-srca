# Online giving (Stripe)

A working Give page that SR&C can switch on when it is ready. **It ships switched off** (team decision, 2 Dec 2026): it shows in admin under Website › Giving, and the public site has no Give page and no Give button until SR&C turns it on. While it is off, `/give` sends people to the inquiry form, which is what the client asked for (Devin, via Prof Cutler: donors use the inquiry/CRM flow for now). Prof Anderson asked teams to look into what donations would take and offer a sample. This is that sample.

This is not the `donations` table. `donations` holds gifts SR&C has received, typed in by staff on Data Tables and added up on the Accountability page. Gifts paid on the Give page go in `online_gifts`. The two are separate on purpose: `online_gifts` holds the giver's name and email, and `donations` never does.

## What "off" means

Two things must both be true before the Give page is on:

1. The server holds a Stripe key (`STRIPE_SECRET_KEY`).
2. An admin chose Test or Live on the Giving screen, and the choice matches the kind of key.

Production has no Stripe key, so today:

- `GET /give` and `POST /give/checkout` redirect to `/contact?type=donor`. `/give/thanks` redirects to `/give`.
- `POST /stripe/webhook` answers the site's normal "Page not found".
- No public page links to `/give`. Get involved keeps its "Ask About Giving" button. `/give` is not in the sitemap.
- Every page sends the same security headers as before.
- No page that existed before reads `online_gifts` or `site_settings`. With no key, `services/giving.js` `mode()` answers "off" without a database query, so the site also works in the minutes between a deploy and its migration.

A mode that does not match the key is treated as off: a test key can never take real money, and a live key is never used unless an admin chose Live and ticked the checklist.

## Why it is off until SR&C decides

SR&C is a charitable trust in the Solomon Islands. Three things are not settled, and no software setting settles them:

- **Who receives the money.** Stripe needs an account in a country it supports. SR&C has to decide which organisation holds that account.
- **Tax and receipts.** Whether a giver in another country can deduct a gift is not established. The Give page says nothing either way; it says a payment receipt comes by email and points people who need a particular receipt to the inquiry form. SR&C should take advice before changing that wording.
- **Accounting.** How online gifts are recorded and reported.

The Live checklist on the Giving screen asks an admin to confirm all three.

## How it works

- `/give`: the Give page (`routes/public/give.js`, `views/public/give.ejs`). Monthly is chosen by default. Amount tiers, an "other amount" box, and a box that shows what the chosen amount could help pay for (see "What a gift could help pay for" below).
- **SR&C's own figures are calculated, never typed.** `services/results.js` `givingFacts()` reads approved field reports on real projects only:
  - average tuition per student per term = tuition paid ÷ students enrolled, across approved school reports;
  - how much each business is still short each month = latest approved costs − revenue.
  Solomon Islands dollars are converted at `SBD_PER_USD`. Until staff approve reports on real projects there is nothing to calculate, and the page shows the researched estimates below and no results band. Sample projects never count.
- The page uses SR&C's real before-and-after home photos (`BRAND_GUIDE.md`), shown only with consent recorded, like every public page.
- **Stripe Checkout** takes the payment on Stripe's own page: cards, Apple Pay and Google Pay, and US bank account (ACH). From $1,000 the page suggests bank transfer and shows the fee difference, using Stripe's standard US prices; check them against the live account. Card details never touch this site.
- **No `stripe` npm package.** `services/giving.js` calls Stripe's API with Node's `fetch` and checks the webhook signature with Node's `crypto`. It sends `Stripe-Version: 2026-11-18.endive`, the version the first build was tested with.
- Gifts are saved in `online_gifts` by the **webhook** (`POST /stripe/webhook`) and by the **thank-you page**, both keyed on Stripe's payment id (`stripe_ref`, unique), so a gift is never counted twice. A monthly gift adds one row per paid month. Givers are matched to the CRM by email.
- The webhook is signed with `STRIPE_WEBHOOK_SECRET`. A notification with no signature, a wrong one, or one older than five minutes gets a 400 and saves nothing.
- **Security headers.** The Give page's form ends on `checkout.stripe.com`, so that one response allows it in `form-action`, and only while giving is on. No other page's headers change (`services/securityHeaders.js`).
- `/admin/giving` (admins only): the state, the steps to turn it on, the switch, and gifts. **Off / Test / Live**:
  - Test works only with `sk_test_` keys and shows a "no real money" note; the page is hidden from search engines.
  - Live works only with `sk_live_` keys and after an admin ticks the checklist. Who turned it live and when is shown.
  - Changing the mode asks for the admin's password again and is written to the Audit Log.
- Migration `20261209_01_online_gifts.js` creates `online_gifts` and `site_settings` (the mode and the checklist), both with row level security on.

## What a gift could help pay for

The box under the amounts shows up to three lines for the chosen amount, for example "About 2 sheets of roofing iron for home repairs". A monthly gift is counted over 12 months and the line says so.

- **Where the figures are.** `services/givingEstimates.js` holds one list: a refurbished laptop, a 5,000 litre rainwater tank, a year of school fees (junior and senior secondary), a sheet of roofing iron, and a start-up grant for a small business. Each has a US dollar cost, the source's name and link, and the month it was read.
- **They are research figures, not SR&C's prices.** Each comes from a published source in the Solomon Islands or the region (government notices and releases, and two charity grant reports), read on 3 December 2026. Solomon Islands and Australian dollars were converted at the Central Bank of Solomon Islands rate for that day, and every figure was rounded up so the page does not overstate a gift. The comments in the file show the sums. The page labels the lines as estimates and lists every source under "How are the estimates worked out?" in Before You Give.
- **Real figures replace them.** When approved reports give an average tuition figure, the school line uses it and the researched school fee is left out. When a business is short of its monthly costs, that line replaces the researched start-up grant. Lines from reports come first.
- **The rules.** Counts are rounded down. Under one whole thing the line gives a share in words ("about a quarter of"), rounded down. A share under 5% gets no line. One line for each area of work. Every line is worked out from the whole gift, so the note under the box says to read the lines as "or", not "and". Nothing says a gift buys a particular thing: the same note says gifts go where the need is greatest.
- **One wording, used twice.** `public/js/give-lines.js` writes the lines. The server loads it to draw the box (so it is there with scripts off) and the page loads the same file to redraw it when the amount changes.
- **To change a figure:** edit the item's `usd`, `basis`, source fields and the comment with the sum in `services/givingEstimates.js`, then run `node tools/giving-estimates-check.js`. To remove an item, delete it. Do not add an item without a published source. Check the figures again at least once a year: prices and the exchange rate move.
- **Ask SR&C.** Before the page goes Live, SR&C should read the list and say whether these costs match what it pays. Its own figures are better than any of these.

## Settings

| Setting | What |
|---|---|
| `STRIPE_SECRET_KEY` | A Stripe secret key: a test key for the demo, a live key for real gifts. Without it online giving is off. |
| `STRIPE_WEBHOOK_SECRET` | The signing secret of the webhook endpoint in the Stripe Dashboard. Without it `/stripe/webhook` is "Page not found"; gifts are still saved from the thank-you page, but later months of a monthly gift are not. |

Neither is required: the app starts without them.

## Turning it on

1. Open the Stripe account for the organisation that will receive gifts.
2. On Beanstalk, set `STRIPE_SECRET_KEY`.
3. In Stripe (Developers › Webhooks) add an endpoint for `https://solomonrise.org/stripe/webhook` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `invoice.paid`. Set its signing secret as `STRIPE_WEBHOOK_SECRET`.
4. Turn on email receipts in Stripe (Settings › Customer emails) so givers get one. The Give page says they do.
5. Sign in as an admin, open Website › Giving and choose Test. Give with card 4242 4242 4242 4242, any future date and any CVC, once as a monthly gift and once as a one-time gift. Check that both show on the Giving screen.
6. For real gifts: replace the two settings with the live account's, tick the three checks and choose Live.

Before choosing Live, also fix what still assumes giving is off:

- The chatbot is told SR&C has no online checkout (`services/publicChatbot.js`).
- The Privacy page does not mention payments or what `online_gifts` stores.
- `/give` is not in `sitemap.xml`.
- `online_gifts` has no retention rule in `services/retention.js`.
- Online gifts are not added to the Accountability totals. Staff add a row to `donations` on Data Tables.

## Testing locally

```bash
stripe listen --api-key "$STRIPE_SECRET_KEY" --forward-to localhost:3000/stripe/webhook
```

Copy the signing secret it prints into `STRIPE_WEBHOOK_SECRET`, sign in as an admin, set Giving to **Test**, and give with the test card above.

## What was tested

- **1 Dec 2026, against Stripe's test mode, with the first build** (it used the `stripe` package): a $35 monthly gift and a $100 one-time gift by test card both reached the thank-you page and were saved once each. The bank-account option appeared in Checkout; the test bank's sign-in was not run through.
- **3 Dec 2026, this build, with no call to Stripe** (Stripe's answers were stubbed): off by default with no settings; the fresh and upgrade migrations and their rollback; the Giving screen for each role; Checkout requests carry the right amount, frequency and metadata; the webhook accepts a correct signature, refuses a wrong, changed or old one, and saves a repeated event once.
- **Not yet tested:** this build against real Stripe test mode. Run step 5 above before any demo with keys.

## Not built

- QuickBooks. Once the live account exists, connect Stripe to QuickBooks with an existing sync app instead of custom code.
- A self-service page for givers to change a monthly gift (Stripe's customer portal). For now they email SR&C.
- Gifts are matched to existing CRM contacts but do not create new ones (the CRM needs a country and other fields the payment page does not ask for).
