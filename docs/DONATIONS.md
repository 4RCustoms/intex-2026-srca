# Online donations (Stripe)

A working Give page that SRCA can switch on when it is ready. **It is off by default.** While it is off, every Give button goes to the inquiry form, which is what the client asked for (Devin, via Prof Cutler: donors should use the inquiry/CRM flow for now, partly because US tax deductibility is complicated). Prof Anderson asked teams to look into what donations would take and offer a sample. This is that sample.

## Why it is off until SRCA decides

SRCA is a charitable trust in the Solomon Islands. US donors cannot deduct gifts to a charity outside the US, and Stripe does not open accounts for Solomon Islands organisations. No software setting fixes that; it needs a **US entity to receive the money**, usually a fiscal sponsor or a "Friends of SRCA" 501(c)(3). When that exists, its Stripe account's live keys go on the server, an admin ticks the checklist, and the page goes live. The code does not change.

## How it works

- `/give`: the Give page. Monthly is chosen by default (steady gifts let SRCA plan a term or a business's costs). Amount tiers, an "other amount" box, and a box that shows what the chosen amount does.
- **Impact figures are calculated, never typed.** `services/donations.js` `impactFacts()` reads approved field reports, the same data as the public results:
  - average tuition per student per term = tuition paid ÷ students enrolled, across approved school reports;
  - how much each business is still short each month = latest approved costs − revenue.
  Solomon dollars are converted at `SBD_PER_USD` in `services/results.js`. The page shows how each figure is worked out, and the as-of date.
- The page uses SRCA's real before-and-after home photos, not staged hardship (`BRAND_GUIDE.md`), and photos show only with consent recorded, like every public page.
- **Stripe Checkout** takes the payment on Stripe's own page: cards, Apple Pay and Google Pay, and US bank account (ACH). From $1,000 the page suggests bank transfer and shows the fee difference. Card details never touch this site.
- Gifts are saved in `donations` by the **webhook** (`POST /stripe/webhook`) and by the **thank-you page**, both keyed on Stripe's payment id, so a gift is never counted twice. A monthly gift adds one row per paid month. Donors are matched to the CRM by email.
- `/admin/donations`: gifts, totals and the switch. Viewers see gifts; only admins change the mode. **Off / Test / Live**:
  - Test works only with `sk_test_` keys and shows a "no real money" note; the page is hidden from search engines.
  - Live works only with `sk_live_` keys and after an admin ticks the checklist (account owner, accountant, tax wording). Who turned it live and when is shown.
  - A mode that does not match the keys on the server is treated as Off.

## Settings

| Variable | What |
|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_…` for the demo, `sk_live_…` for real gifts |
| `STRIPE_PUBLISHABLE_KEY` | `pk_test_…` / `pk_live_…` (kept for later embedded forms; Checkout does not need it) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` from the webhook endpoint in the Stripe Dashboard |

On Beanstalk, add a webhook endpoint in Stripe (Developers → Webhooks) for `https://solomonrise.org/stripe/webhook` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `invoice.paid`, then set its signing secret. Turn on email receipts in Stripe (Settings → Customer emails) so donors get one.

The demo uses a separate Stripe account, "SRCA Demo sandbox", not anyone's business account.

## Testing locally

```bash
stripe listen --api-key "$STRIPE_SECRET_KEY" --forward-to localhost:3000/stripe/webhook
```

Copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET`, sign in as an admin, set Donations to **Test**, and give with card 4242 4242 4242 4242, any future date and any CVC.

Tested on 2026-12-01: a $35 monthly gift and a $100 one-time gift by test card both reached the thank-you page and were saved once each (the webhook and the thank-you page both fired). Webhooks answered 200; an unsigned webhook gets 400. The bank-account option appears in Checkout; the test bank's sign-in was not run through. Off redirects to the inquiry form; Live is refused without live keys and the checklist. No sideways scroll at 375 px; the page is about 270 KB.

## Not built

- QuickBooks. Once the live account exists, connect Stripe to QuickBooks with an existing sync app instead of custom code.
- A self-service page for donors to change a monthly gift (Stripe's customer portal). For now they email SRCA.
- Gifts are matched to existing CRM contacts but do not create new ones (the CRM needs a country and other fields the payment page does not ask for).
