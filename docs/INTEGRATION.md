# How to add your feature to the app

The public site is the foundation. Admin, the CRM, the field app, email and AI all plug into it. This page says what exists and exactly where each feature connects.

## What exists now

| Piece | Where | What it does |
|---|---|---|
| App entry | `app.js` | Express setup, shared template values, 404 and error pages. Routers are mounted here. |
| Public routes | `routes/public/index.js` | Home, About, Our work, pillar pages, Businesses, business profiles, Get involved, Contact form, Privacy, `robots.txt`, `sitemap.xml` |
| Layout | `views/partials/top.ejs`, `bottom.ejs` | Head tags, header, nav, footer. Every page includes both. |
| Styles | `public/css/site.css` | Brand colors, type and spacing as CSS variables, plus shared components |
| Public numbers | `services/results.js` | Calculates headline figures from approved field entries |
| Form rules | `services/inquiryForm.js` | Inquiry types, support types and server-side validation |
| Staff authentication | `routes/admin/index.js`, `services/staffAuth.js` | Password plus TOTP sign-in, server-side role checks, session logout and staff overview |
| Staff pages | `views/admin`, `public/css/admin.css` | Phone-first sign-in and admin overview using live queue counts |
| Public chatbot | `services/publicChatbot.js`, `routes/public/index.js`, `public/js/chatbot.js` | Homepage answers from organization facts, pillars and sample public results through Gemini |
| Database | `db/migrations`, `db/seeds` | Tables below, with labeled sample data |

## Run it

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
createdb srca_dev
```

```bash
npm run migrate && npm run seed
```

```bash
npm run dev
```

Open http://localhost:3000.

### Databases

| Use | Where | How the app connects |
|---|---|---|
| Your own machine | Local PostgreSQL | `DATABASE_URL=postgres://localhost:5432/srca_dev` |
| Shared while we build | Supabase project `Intext` (ref `sbbkcwpbpfirhewytfqq`, region us-east-1). The team has been added to it. | `DATABASE_URL=postgresql://postgres.sbbkcwpbpfirhewytfqq:PASSWORD@aws-2-us-east-1.pooler.supabase.com:5432/postgres` and `DATABASE_SSL=true`. This is the session pooler; the direct `db.…supabase.co` address only works on networks with IPv6 and fails on most home and campus Wi-Fi. Replace `PASSWORD` with the database password (get it from Jordan, person to person). If it has special characters, percent-encode them. |
| Graded and final | AWS RDS PostgreSQL | The `RDS_*` variables Beanstalk sets; see `knexfile.js` |

Supabase is only a shared development database. IS 404 requires RDS or Aurora for the real one.

**IS 402 SQL script:** `db/srca.sql` creates every table and fills it with sample data. Load it into an empty database with `psql -v ON_ERROR_STOP=1 -d <db> -f db/srca.sql`. It is generated, not hand-written:
- `tools/export-sql.js` builds a throwaway local database from the migrations, the seed and a few extra SAMPLE rows (`tools/export-sql-sample.js`), then exports it with `pg_dump`;
- it then loads the file into a second empty database and checks every table's row count;
- re-run it after any migration: `DATABASE_URL=postgres://postgres@localhost:5432/postgres node tools/export-sql.js`.

The app runs on a database made from the file, with no migrations pending.

The shared database already has both migrations so far (`20261130_01` and `20261201_01`) and the sample data, as of 30 Nov. If you add a migration, run `npm run migrate` against it after your pull request merges.

Supabase also publishes tables through its own web API. Every table there has row level security turned on with no policies, which blocks that API; our app connects as the table owner and is not affected. **A table created by a new migration does not get this automatically.** After migrating the shared database, turn it on for the new table in the Supabase dashboard, or contact form data could be read by anyone.

## Tables

| Table | Key | Notes |
|---|---|---|
| `pillars` | `pillar_id` | The three areas of work. `slug` is used in URLs. |
| `projects` | `project_id` | Projects and businesses together; `kind` is `project` or `business`. Has `latitude`, `longitude`, `province`. `finished_on` is set when an admin marks it finished (Projects page); nothing public reads it yet. |
| `field_entries` | `entry_id` (UUID made on the phone) | `entry_type`: `visit`, `people_served`, `business_metrics`, `story`, `school_report`. `review_status`: `pending`, `approved`, `rejected`. `business_metrics` reports carry `monthly_revenue` and `monthly_costs`; the business pages use both for progress toward covering costs. `school_report` entries carry `students_enrolled` (latest report per project counts) and `tuition_paid` in SBD (every report adds up); the Education page shows both, with tuition converted to US dollars at the fixed `SBD_PER_USD` rate in `services/results.js`. Approved `story` entries with a `story_title` appear on `/success-stories`, which only the pillar pages link to. |
| `donations` | `donation_id` | Gifts received: `received_on`, `amount_usd`, `source_type` (`individual`, `foundation`, `business`, `government`, `other`) and an optional `pillar_id` (empty means general support). No name or contact column, on purpose: givers stay in the CRM. Admins add rows on the admin Data Tables page; the public Accountability dashboard shows totals only. |
| `online_gifts` | `online_gift_id` | Gifts paid on the Give page through Stripe (`docs/DONATIONS.md`). `stripe_ref` is Stripe's payment id and is unique, so a gift is saved once. Holds the giver's name and email; shown only at `/admin/giving`. Empty while online giving is off. Not the same as `donations`. |
| `site_settings` | `key` | Key and value settings an admin changes: `giving_mode` (`off`, `test`, `live`), `giving_live_checklist`, and the changed wording of two automatic emails (`email_wording_auto_reply`, `email_wording_owner_notice`; absent means the standard wording). |
| `university_problems` | `problem_id` | Open problems on the university project board. `status`: `open`, `team_selected`, `closed`. |
| `university_applications` | `application_id` | A team's application for one problem. `status`: `to_score`, `approved`, `declined`, `withdrawn`. `inquiry_id` links the inquiry saved with it. `decided_by`, `decided_at`, `decision_note`. |
| `university_scores` | `score_id` | One row per reviewer per application (unique). `fit_score`, `feasibility_score`, `skills_score`, `cost_score`, each 1 to 5, and a `comment`. |
| `university_milestones` | `milestone_id` | Funding stages for an approved team: `title`, `due_on`, `amount_cents`, `status` (`planned`, `report_received`, `released`), `released_by`, `released_at`. |
| `university_progress_reports` | `report_id` | A progress report recorded against a milestone: `summary`, `submitted_at`, `received_by`. |
| `contacts` | `contact_id` | One row per email address. |
| `inquiries` | `inquiry_id` | Belongs to a contact. `status`: `new`, `contacted`, `in_conversation`, `partner_donor`, `closed`. |
| `inquiry_pillars` | (`inquiry_id`, `pillar_id`) | Multi-select answers |
| `inquiry_support_types` | (`inquiry_id`, `support_type`) | Multi-select answers |
| `staff_users` | `staff_user_id` | Staff email, password hash, role, encrypted TOTP factor and active state. Roles are `admin`, `editor` and `viewer`. |
| `staff_sessions` | `sid` | Server-side Express sessions shared by app instances through PostgreSQL. |
| `media_consent_events` | `media_consent_event_id` | Append-only photo and story consent or withdrawal history, with staff author and guardian evidence where required. |
| `staff_audit_events` | `staff_audit_event_id` | Staff-attributed export and change events; export logs store a row count without inquiry contact data. |
| `security_decoy_events` | `decoy_event_id` | One row per request to a decoy URL: the decoy path, method and time. No IP, cookies, headers or request data. |
| `email_log` | `email_log_id` | One row per email the site tried to send: `to_address`, `kind`, `subject`, optional `inquiry_id`, `status` (`sent`, `not_sent`) and a plain `reason`. Written only by `deliver()` in `services/email.js`; rows are never changed. No message text, so no setup link or reply is stored. Rows go when their inquiry is deleted by the retention job. |

This schema is a starting point. The IS 402 normalization may change it. Change tables with a **new** migration file and tell the team in your PR; do not edit a merged migration.

### Staff sign-in setup

Set `SESSION_SECRET` to a stable random value of at least 32 characters in production. Set `MFA_ENCRYPTION_KEY` to a base64-encoded 32-byte random key; keep both values in the hosting environment or Secrets Manager, never in the repository. After `npm run migrate`, run `node tools/create-staff-user.js` in an interactive terminal to create a staff account. The command asks for an email, name, role and hidden password, then prints a one-time `otpauth://` URI for the staff member's authenticator app. Treat that URI as a password and save it privately; it is not shown again. It also prints 8 one-time recovery codes: each can be typed in the "Authenticator code" box instead of a code if the phone is lost (only their hashes are stored, and each use is in the staff audit log). If someone loses their password or authenticator, a person with server access checks who is asking and runs `node tools/reset-staff-access.js`: it sets a new password and/or authenticator (or, with "codes", only new recovery codes, for accounts made before codes existed), issues new recovery codes, ends that person's sessions, clears any lock and records the reset in the audit log.

The login form requires the password and the current six-digit authenticator code. Sessions are stored in PostgreSQL, use an HTTP-only SameSite cookie, and are marked Secure in production. The admin overview is available to all roles; route handlers must use `services/staffAuth.js` `requireRole()` for each protected action.

The staff account and session tables enable PostgreSQL row level security without public policies. The app connects as the table owner, so its Knex queries continue to work while the Supabase public API cannot read staff credentials or sessions.

## Rules for every feature

1. **Your own router.** Create `routes/<area>/index.js` and mount it with one line in `app.js`, above the 404 handler: `app.use('/admin', require('./routes/admin'));`
2. **Your own views folder**, `views/<area>/`. Start each page with `<%- include('../partials/top') %>` and end with `<%- include('../partials/bottom') %>`.
3. **Every render passes `title` and `description`.** Staff and field pages also pass `noindex: true`.
4. **Use the CSS variables and existing classes** in `site.css` (`.wrap`, `.section`, `.split`, `.button`, `.badge`, `.lead`, `.statement`, `.shot`, `.field`, `.cards`, `.card`, `.tiles`, `.rows`, `.facts`, `.values`, `.tag`, `.error`). Add area-specific styles in your own file, `public/css/<area>.css`.
5. **Shared files** (`app.js`, `top.ejs`, `bottom.ejs`, `site.css`, migrations): keep changes to a few lines and call them out in the PR.

## Public homepage chatbot

- The homepage widget posts to `POST /api/public-chat`; it does not use admin routes, inquiry tables, staff records, photos or field-entry details.
- `services/publicChatbot.js` builds context from `services/org.js`, `services/programs.js`, public pillar names and summaries, and `services/results.js` headline figures. The figures are marked Sample because the public site currently labels them that way.
- The server calls the Gemini Developer API with Node's built-in `fetch`. No browser key or extra package is needed. Set `GEMINI_API_KEY` in the server environment and optionally `GEMINI_MODEL` (default: `gemini-3.8-flash`); never put the key in a view or public JavaScript file.
- The starter integration uses Google's free tier, subject to current rate limits and terms. Free-tier content may be used by Google to improve its products. The widget says this before visitors submit a question, and the privacy page repeats it.
- SRCA does not save chat messages. The browser keeps at most six turns in memory for the current page only. The server limits requests to ten per 15 minutes and rejects obvious email addresses and phone numbers; the notice tells visitors not to enter personal information.
- Giving remains person to person through the inquiry form. When a visitor asks about donations or giving, the guide may gently point to `/contact?type=donor`; it must not claim online checkout, tax treatment, or an unverified donation method.
- If Gemini is unavailable or unconfigured, the page remains usable and the widget shows a plain retry/contact message. No extra database table or migration is required.
- **Stress test:** `DATABASE_URL=postgres://postgres@localhost:5432/<local db> node tools/chatbot-stress-test.js`. It starts the site on a spare port with Gemini replaced by a local stand-in, so nothing goes to Google, and runs 48 checks:
  - tricky questions (jailbreaks, contact details, bad input);
  - privacy (what is sent to Gemini);
  - cleaning of what the model says;
  - Gemini being slow, busy, down or hanging;
  - load (one visitor asking too often, 100 at once, the 300-a-day cap).
  It refuses to run against a database that isn't on your computer. What the real Gemini says to a jailbreak can't be tested this way.

### Gemini key and data (checked 2 Dec)
- **Where the key lives:** only in the server environment. On AWS it is a Beanstalk environment property (Configuration › Updates, monitoring and logging › Environment properties › `GEMINI_API_KEY`); locally it is in `.env`, which git ignores. It is read only by `services/publicChatbot.js` and `services/replyDraft.js` and sent only in the `x-goog-api-key` header to `generativelanguage.googleapis.com`.
- **Restrict the key in Google Cloud** (APIs & Services › Credentials › the key): API restrictions › "Generative Language API" only. Keep it on the free tier, or set a budget in Billing. If it ever leaks, delete it there, make a new one and update the Beanstalk property.
- **What the homepage chat sends:** the visitor's question, up to six earlier turns of the same chat, and the public facts JSON (organization facts, pillar names and summaries, sample headline results). Questions with an email address or phone number are refused before anything is sent.
- **What it never sends:** inquiries, contacts, notes, staff accounts, field entries or photos. Those tables are not read by `services/publicChatbot.js`.
- **Checked by:** running the app with a fake key and a local stand-in for Gemini that records each request. The key appeared in no page, script, stylesheet or chat reply, only in the request header; the recorded request held the question and the public facts and none of the contact or staff emails in the database.
- The AI draft reply on the inquiry page (`services/replyDraft.js`) uses the same key but sends different data: the visitor's message with emails and phone numbers removed, and their first name. Staff press "Draft with AI" for it; nothing is sent automatically.

## Where each feature connects

### Login, roles and MFA
- Nothing exists yet. No sessions, no `users` table.
- Add `express-session` in `app.js` before the routers, a `users` table (role: `admin`, `editor`, `viewer`), and a `requireRole('editor')` middleware in `routes/admin/`.
- When logged in, set `res.locals.user` in `app.js` so `top.ejs` can show the Admin link. This is the "new tab appears after login" the team agreed on.
- `/admin`, `/field` and `/login` are already blocked in `robots.txt`.

### Admin shell (staff area layout)
- Signed-in staff pages get a sidebar and a top bar from `views/partials/top.ejs` (it includes `views/admin/partials/sidebar.ejs` and `topbar.ejs`; `bottom.ejs` closes the wrappers). The sign-in page keeps the plain logo header.
- **The list of areas is `services/adminNav.js`**: label, path, lowest role, sidebar group, and a `count` key for the badge. The sidebar, the role check and the "not built yet" pages all read it. **Editors and viewers only reach Pages, Blog posts and Media** (viewers read-only), plus My account and page previews; editors can also look at Projects and Businesses (read-only); every other area is admin only, and `/admin` sends them to Pages. `routes/admin/workspaces.js` checks every `/admin/*` address against this list before the area's own route runs, and an address not in the list is admin only. To open a new area to editors, give its entry `role: 'editor'` or `'viewer'`.
- **The list of areas is `services/adminNav.js`**: label, path, lowest role, sidebar group, and a `count` key for the badge. The sidebar, the role check and the "not built yet" pages all read it. **Editors and viewers only reach Pages, Blog posts, Media and Menus** (viewers read-only), plus My account and page previews; every other area is admin only, and `/admin` sends them to Pages. `routes/admin/workspaces.js` checks every `/admin/*` address against this list before the area's own route runs, and an address not in the list is admin only. To open a new area to editors, give its entry `role: 'editor'` or `'viewer'`.
- `routes/admin/workspaces.js` loads the sidebar links and counts for every `/admin/*` request (`res.locals.adminNav`, `res.locals.adminCounts`) and serves a "not built yet" page for each area with `built: false`.
- **To build an area:** add your route (with `staffAuth.requireRole(...)`) and views, set `built: true` on its entry in `services/adminNav.js` and delete its `plan`. The placeholder route then disappears on its own.
- Styles are the last section of `public/css/admin.css`. Staff pages start content at the left; do not centre it.

### Data Tables (admin grid)
- `GET /admin/data?table=...` shows one table at a time in a grid. Everyone signed in can read; editors edit cells and add records; admins delete.
- **The tables shown are a fixed list in `services/dataTables.js`**, with each column's kind, limits and choices. A table that is not listed there (staff accounts, sessions, migrations) can never be shown or changed. To add a table or column to the grid, add it to that file.
- `contacts`, `inquiries` and their linking tables are read only here. Staff change them in the Inquiries pages, which keep owners, notes and history. `field_entries.review_status` is read only here and changed in the Review Queue.
- Every value is checked on the server (`parseValue`), by kind: length, whole numbers, ranges, dates, listed choices, and that a linked record exists.
- **Change log:** `data_changes` stores who, when, the column, and the old and new values for each edit, and the whole record as JSON for each insert and delete. A change and its log line are written in one transaction.
- A record that other records point to cannot be deleted; the page says so.
- Editing in place needs `public/js/admin-data.js`. Without it the grid is still readable and Add Record and delete still work.
- Run `npm run migrate` after this merges (adds `data_changes`, with row level security on).

### Projects and Businesses (admin, Programs group)
- `GET /admin/projects` lists every row of `projects` with its pillar, type, status, place and field activity (last report, reports approved, people served). `GET /admin/projects/:id` shows one with its newest 25 field reports. Editors and admins may look; only admins add, edit, finish or delete. Routes: `routes/admin/projects.js`; queries and form checks: `services/projectAdmin.js`.
- It edits the same `projects` rows as Data Tables, so a change reaches the field app list (`/field/api/projects`), the impact map and the pillar pages with no extra step. The `slug` is made from the name when a project is added and does not change after, so public links keep working.
- **Delete** asks for the password again and is refused when the project has field reports or a university problem. The page offers **Mark as finished** instead, which sets `projects.finished_on` (migration `20261210_02_project_finished.js`). Nothing in the field app or the public site reads `finished_on` yet: a finished project still shows in both.
- `GET /admin/businesses` shows each business with its latest approved monthly report. The figures come from `results.businesses()` in `services/results.js`, the same call the public business pages use. **There is no field for money or headcount here.** Admins edit only the profile the public page shows: name, summary, stage, start date (`routes/admin/businesses.js`). The business photo is still chosen by slug in `services/photos.js`.
- People served is counted as in `services/results.js`: headcounts added up, a named person once per project. Names of people served are never read on these pages.
- Every create, edit, finish, reopen and delete writes a `staff_audit_events` row (`project_created`, `project_updated`, `project_finished`, `project_reopened`, `project_deleted`, `business_updated`, target type `project`) in the same transaction as the change. Edits store the old and new value of each changed field; a delete stores the whole record.

### CRM
- Inquiries arrive in `contacts` and `inquiries` from `POST /contact`. The CRM reads and updates those tables; it does not need its own copy.
- The staff inquiry queue is `GET /admin/inquiries`; a record is `GET /admin/inquiries/:id`. Viewers can read the queue and record, while editors and admins can change status and owner, add private notes, and attach additional contacts.
- Statuses already exist in `inquiries.status`. Migration `20261201_03_admin_crm_record_details` adds nullable `inquiries.owner_user_id` (a staff user), `inquiry_notes` and `inquiry_additional_contacts`. The first-response timestamp for the 5-business-day flag remains to add.
- New notes and additional-contact tables have row level security enabled without public policies, so only the app's database connection can read them.
- Filters at `GET /admin/inquiries` cover type, status, pillar and owner; pillar matching uses `inquiry_pillars` without duplicating inquiries.
- `GET /admin/inquiries/export.csv` is admins only, applies the same filters and writes a row to `staff_audit_events`.
- Migration `20261201_05_admin_crm_export_audit` creates the audit table with row level security enabled and no public policies. Export audit details include the row count and staff ID, not contact fields.
- Inquiry, contact, note and additional-contact edits are staff-attributed in `staff_audit_events`; inquiry details show a bounded change history without private message or contact values.
- Migration `20261201_06_admin_crm_reversible_archive` adds archive timestamps and staff attribution to inquiries, notes and additional contacts. Editors can restore these rows; archiving an inquiry keeps its contact, notes and answers attached.
- **No reply after 5 business days:** `services/responseDeadline.js` holds the rule. An inquiry is due on the 5th working day (Monday to Friday, UTC dates, no holidays) after the day it arrived, and is overdue once that day has ended while its status is still `new` and it is not archived. Moving the status past New is what records a first response. The list shows an "Overdue · no reply" tag and a filter, the detail page shows the due date, Today shows a count, and the CSV export follows the same filter. There is no new column: the rule reads `status` and `created_at` only.

### Email (auto-reply and staff notification)
- Connect in `routes/public/index.js`, in `POST /contact`, right after the transaction and before the redirect.
- Built: `/admin/contacts` lists everyone who has written to SRCA, one row per person, with a stage (the furthest any of their active inquiries has got), search and a stage filter. Read only; people and statuses are edited from their inquiry.
- Built: staff can reply to an inquiry from its page (`/admin/inquiries/:id/reply`). "Draft with AI" (`services/replyDraft.js`, needs `GEMINI_API_KEY`) sends only the visitor message with emails and phones removed plus a first name to Gemini. Staff edit and send; nothing is auto-sent, and the sent text is saved as a staff note.
- Built: when an editor assigns an inquiry to another staff member, `sendOwnerNotice` emails them a link (no visitor details). Links use `PUBLIC_BASE_URL`, or `SITE_URL` when that is empty.
- Built: `services/email.js` sends an auto-reply and a notice to the `STAFF_NOTIFY_EMAIL` inbox from `POST /contact`. A failed email is logged and does not lose the inquiry.
- Built: `sendAccountEmail({ to, fullName, kind, link })` emails a staff member about their account. `kind: 'setup_link'` carries the one-time setup link; `kind: 'field_ready'` gives the field app address and says an admin will give them the password. It never throws, never carries a password, and answers `{ sent: true }` only when SES accepted the message. `routes/admin/users.js` calls it.
- **Real sending uses AWS SES** (`@aws-sdk/client-sesv2`, `SendEmail`). It is off until `EMAIL_PROVIDER=ses` is set together with an `EMAIL_FROM` address that SES has verified. The region is `AWS_REGION`, or `us-east-2` when that is not set. Otherwise `deliver()` writes the message to the server log (only the subject, in production), so local work needs no AWS account. A missing setting is reported once at start-up and never stops the site or an inquiry being saved.
- **Sender and replies:** every email is from `EMAIL_FROM` and carries `EMAIL_REPLY_TO` as its Reply-To. Live values: `Solomon Rise & Care <info@solomonrise.org>` and `info@solomonrise.org`.
- **The site never says "sent" when nothing was sent.** `deliver()` answers `{ sent: true }` only when SES accepted the message, `{ sent: false }` when email is off, and throws when SES refused. `ready()` says whether email is switched on. On the live site the inquiry reply page shows "Email is not switched on" before staff write, and after Send it says nothing was sent, keeps the text, and writes no note and no audit row. On a developer's machine the message is printed in the terminal and the note is still written, so the flow can be tried without AWS.
- **When SES fails:** a throttle or a passing fault gets one more try after 0.4 seconds, and no more. A refusal (`MessageRejected`, which in the sandbox means the recipient is not verified) is not tried again. The log line is `[email] not sent: <plain reason> (<error name>)`. It never holds the AWS message text, because that can contain the recipient's address.
- SES uses the credentials of the server's AWS role, so there is no key to store.
- **Email log and the Emails screen:** `deliver()` writes one `email_log` row per attempt (sent, or not sent with a plain reason). Pass `kind` (a key of `KINDS` in `services/email.js`) and, for an inquiry, `inquiryId`; without a kind the row says "Other". `/admin/emails` (`routes/admin/emails.js`, admins) lists them with filters and links to the inquiry. Nothing can be sent again from that screen, because the text is not kept: a failed reply is sent again from its inquiry.
- **Wording:** the automatic reply and the assigned-inquiry notice can be changed by an admin at `/admin/emails/wording`. `WORDING` in `services/email.js` holds the standard text and the `{fields}` filled in when sent; a changed text is kept in `site_settings` and each change is in the audit log (`email_wording_changed`). Subjects are fixed in code.

#### Turning email on in AWS (checklist)

Everything is in region **us-east-2**. DNS for `solomonrise.org` is a Route 53 hosted zone, so every record below goes there. A public lookup on 2 Dec 2026 showed no MX, no SPF and no DMARC record on the domain. The `info@solomonrise.org` mailbox is hosted by Network Solutions.

Start step 8 first: AWS takes about a day to answer.

1. **Domain identity.** SES > Identities > Create identity > Domain `solomonrise.org`, Easy DKIM, RSA 2048.
2. **DKIM.** SES shows three CNAME records (`<token>._domainkey.solomonrise.org` pointing at `<token>.dkim.amazonses.com`). Add all three in Route 53; the "Publish DNS records to Route 53" button does it. Wait until the identity says Verified.
3. **Custom MAIL FROM.** On the same identity set the MAIL FROM domain to `bounce.solomonrise.org`, with "Use default MAIL FROM domain" if the MX is missing. Add the two records SES shows:
   - MX `bounce.solomonrise.org` → `10 feedback-smtp.us-east-2.amazonses.com`
   - TXT `bounce.solomonrise.org` → `"v=spf1 include:amazonses.com ~all"`
4. **Mailbox MX on the root domain.** Without these, `info@solomonrise.org` receives nothing, and nobody sees replies or bounce notices. Sign in to Network Solutions, open the mail settings for the mailbox, and copy the MX host names and priorities it lists. Add them in Route 53 as one MX record set on `solomonrise.org`. Take the values from Network Solutions; do not guess them.
5. **Root SPF.** One TXT record on `solomonrise.org`, and only one: `"v=spf1 include:<the SPF host Network Solutions gives> include:amazonses.com ~all"`. A second SPF record on the same name breaks both.
6. **DMARC.** TXT `_dmarc.solomonrise.org` → `"v=DMARC1; p=none; rua=mailto:info@solomonrise.org"`. Start at `p=none` to watch reports. Tighten it later, once the reports show our mail passing.
7. **Check receiving.** Send a message from a personal mailbox to `info@solomonrise.org` and see it arrive.
8. **Leave the sandbox.** SES > Account dashboard > Request production access. Mail type: Transactional. Website: `https://solomonrise.org`. Say what we send: an automatic reply to people who use the contact form, staff replies to those people, and account notices to our own staff; low volume; bounces and complaints go to the account suppression list.
9. **While still in the sandbox,** SES delivers only to verified addresses. Every address at `solomonrise.org` counts once the domain is verified. Each outside address (teammates, graders, a test visitor) must be verified one by one: SES > Identities > Create identity > Email address, then that person clicks the link AWS sends. Sending to anyone else fails with `MessageRejected`, and the site says the email was not sent.
10. **Permission.** IAM > Roles > the Beanstalk instance role > inline policy `srca-ses-send`. It must allow the action `ses:SendEmail` and nothing else. Resource: `arn:aws:ses:us-east-2:<account id>:identity/*` while in the sandbox, because SES then also checks the recipient's identity. After production access it can be narrowed to `arn:aws:ses:us-east-2:<account id>:identity/solomonrise.org`. If SES has a default configuration set, add `arn:aws:ses:us-east-2:<account id>:configuration-set/*`.
11. **Beanstalk settings.** Add these environment properties on `srca-prod`: `EMAIL_PROVIDER=ses`, `EMAIL_FROM` and `EMAIL_REPLY_TO` (values in the table below), and `STAFF_NOTIFY_EMAIL=info@solomonrise.org` if the shared inbox should get a notice for each new inquiry. `AWS_REGION` and `PUBLIC_BASE_URL` can be left out: the region defaults to `us-east-2` and links use `SITE_URL`. Saving restarts the app.

#### Checking email

Without AWS: `services/email.js` exports `useClientForTest(client)`, which swaps SES for a stand-in with a `send(command)` function. A test script sets `EMAIL_PROVIDER=ses` and a real-looking `EMAIL_FROM`, calls it, and can then make the stand-in succeed, throw `MessageRejected`, or throw `ThrottlingException` once. The app itself never calls it.

After a deploy, with the settings above in place (this works in the sandbox too; the simulator address needs no verifying and costs nothing):

1. Open `/contact` on the live site and send a message with the email `success@simulator.amazonses.com`.
2. Sign in at `/login`, open that inquiry and press Reply. The page must not show "Email is not switched on".
3. Write a line and press Send reply. You land back on the inquiry and a note starting "Emailed a reply to" is there.
4. In the Beanstalk logs (`web.stdout.log`) there is no line starting `[email] not sent`. A line with `AccessDeniedException` means step 10 is wrong; `MessageRejected` means the sender or the recipient is not verified; in the sandbox it is usually the recipient (step 9).
5. Assign an inquiry to a colleague whose address is verified. They get the notice, and pressing Reply in their mail program addresses `info@solomonrise.org`.
6. Archive the test inquiry.
- Still to do: notifying the inquiry's owner once the CRM has owners.

### AI triage and draft replies
- Same connection point as email, or a button in the CRM. Put calls in `services/ai.js`.
- Store suggestions in their own table with the staff override beside them. Never send anything automatically. Send no beneficiary personal information.
- If the AI service is down, the inquiry is saved as normal with no suggestion.

### Field app
- Built. Full detail in `docs/FIELD_APP.md`.
- Version 2 (two records, email-and-password sign-in, the Field employee role): the contract is `docs/FIELD_APP_V2.md`. Run `npm run migrate` after it merges (migrations `20261208_01` to `_03`).
- `GET /field/app.apk` is answered in `app.js`, before the static files: it sends `public/field/app.apk` as a download, or opens `/field/` while that file is missing.
- Lives at `/field/` (`routes/field/index.js`). The service worker is served at `/field/sw.js` from `views/field/sw.js`, not `public/sw.js`, so it only controls the field app and never caches public pages.
- `POST /field/api/entries` (JSON) inserts into `field_entries` with the `entry_id` the phone created, using `.onConflict('entry_id').ignore()`, so a retried sync is safe. Photos: `PUT /field/api/photos/:photoId?entry_id=…` with a JPEG body (up to 4 MB). The server checks the JPEG structure (`cleanJpeg`), then decodes it and writes a fresh JPEG with sharp (`reencodeJpeg`, no metadata, 50-megapixel limit) before storing it in `field_photos`. Anything that fails either step gets "This photo could not be read."
- New entries are always `review_status = 'pending'` and carry `recorded_by` and `recorded_at`.
- Still to add: a version column and the conflict screen, once sent reports can be edited.

### Review queue
- Built at `/admin/review` (`routes/admin/review.js`). Viewers can look; editors and admins approve, reject or move back to review.
- Approving sets `field_entries.review_status = 'approved'`. That is the only step needed for public numbers to update. `services/results.js` reads approved rows on every page load.
- **Do not calculate public figures anywhere else.** If you need a new figure, add a function to `services/results.js`.
- `headline`, `people`, `spending`, `businesses` and `projectsCovered` take an optional `{ projectId, from, to }` (visit dates, `YYYY-MM-DD`). Public pages pass nothing and get all-time figures; the staff Impact screens pass a period, so both use one counting rule.
- **All entries** (`/admin/entries`, `routes/admin/entries.js`, admins): every entry of any status with filters for project, pillar, status, who recorded and visit dates. Read only. Each row opens `/admin/review?entry=<id>`, which shows that one report on the tab for its status.

### Impact (Overview by pillar, Reports)
- Built at `/admin/impact` (`routes/admin/impact.js`) and `/admin/reports` (`routes/admin/reports.js`), admins only. `services/impactReport.js` reads the year or date filter and gathers one pillar's or one project's figures from `services/results.js`. Nothing is counted in the routes.
- Overview by pillar: people served, approved reports, students, workers, money in and out, spending by category and people served by year. Bars are CSS widths; there is no chart library.
- Reports: a summary for a period and a pillar or project, with the projects covered and approved story titles. "Download CSV" (`/admin/reports/export.csv`) writes an `impact_report_export` audit row. "Print or save as PDF" uses the `@media print` rules at the end of `public/css/admin.css` (only `.report-sheet` prints) and `public/js/admin-print.js`.
- A report holds totals and project names only. Do not add anything from `people` or `entry_people` to these two screens or the CSV.

### Story and photo consent
- Staff review the catalog and field stories at `GET /admin/consent`; editor and admin roles can record permission or append a withdrawal event.
- Migration `20261201_04_admin_media_consent` creates `media_consent_events` with row level security enabled and no public policies.
- Each event identifies the person who gave permission and the date staff recorded it. If children appear, the record also requires a guardian name and consent date.
- The newest event controls public display. Photos without current consent render as unavailable, and direct image URLs are checked too; images are not cached so a withdrawal takes effect on the next request. Stories appear at `/stories` only when approved, non-sample and currently consented.
- No supplied photo or sample story is treated as consent evidence. Staff must record real permission before an item becomes public.

### Decoy URLs (honeypot)
- `services/decoys.js` lists fixed addresses the site never uses but scanners try (`/wp-login.php`, `/.env`, `/phpmyadmin`, backup files such as `/backup.zip` and `/db.sql`, and others). `routes/public/decoys.js`, mounted in `app.js` before every other router, saves a hit to `security_decoy_events`, then lets the request fall through to the normal "Page not found".
- After 30 hits from one address in 15 minutes, further hits are not saved, so a scanner cannot flood the table. The limit is per app instance.
- Admins see the last 7 days and the latest 50 hits at `GET /admin/security`.
- Do not link to the decoy paths or add them to the sitemap. The one exception is `ROBOTS_TRAP_PATH` (`/staff-archive`), listed as `Disallow` in `robots.txt` on purpose: search engines obey it and never visit, so a hit means a bot mined robots.txt. Never add a real route at any decoy path.
- Honey staff accounts (`admin@` and `administrator@solomonrise.org`): a sign-in attempt with one is refused with the usual message and recorded as `/login (honey staff account)`. `tools/create-staff-user.js` refuses to create them.
- `/login` has a hidden `website` field, like the contact form. If it is filled, sign-in is refused and recorded as `/login (hidden field filled)`.
- `services/decoyAlerts.js` emails active admins when decoy hits pass its limit, at most once every 15 minutes, and only when email is switched on (see Email).
- Run `npm run migrate` after this merges (adds `security_decoy_events`, with row level security on).

### Impact map
- `GET /impact-map`. Data comes from `results.mapPlaces()`: projects with at least one approved field entry. Approving an entry in the review queue is all it takes for a place to appear.
- No map library. The islands are a static image, `public/img/solomon-islands.svg`; `services/map.js` turns latitude and longitude into a position on it. Change both together if the frame changes.

### University project board
- `GET /university-projects` lists rows from `university_problems`. "Apply" opens the application form for that problem: `/university-projects/apply?problem=<slug>` (`routes/public/university.js`, checks in `services/university.js`).
- An application is saved in one transaction as a `university_applications` row and an inquiry of type `university` (linked by `inquiry_id`), so the team is also in Inquiries and gets the same auto-reply and staff notice as the contact form. Same protections as the contact form (5 posts per 15 minutes, hidden field, time trap), plus a refusal when the `Origin` header is another site.
- Staff area: `/admin/university` (`routes/admin/university.js`, views in `views/admin/university/`), sidebar group "Programs", with a count of applications to score. Tabs: Problems, Applications, Scoring, Funding and reports. Editors and admins may open it and score; only admins add or edit problems, decide, add milestones, record progress reports and record or undo a release, and only admins see the team's contact details. Viewers cannot open it.
- Scoring: four criteria, 1 to 5 each (`CRITERIA` in `services/university.js`): fit with the need, feasibility, team skills, cost and timeline. One `university_scores` row per reviewer per application; a reviewer may change it until a decision. The average shown is the mean of the reviewers' totals out of 20.
- Decision: Approve, Decline (shown as "Not selected") or Team withdrew, each with a note. Approving moves an open problem to `team_selected`. A decided application with no milestones can be reopened for scoring.
- Funding: `university_milestones` hold an amount in whole US cents (`amount_cents`, like `online_gifts`). Statuses `planned`, `report_received`, `released` are shown as Pending, Due, Released. "Release funding" is refused unless a `university_progress_reports` row exists for that milestone. The site records funding; it never moves money. Undoing a release needs a reason and writes its own audit row; the first release row stays.
- Every change writes a `staff_audit_events` row (`university_*` actions) in the same transaction.
- Check: `node tools/university-check.js` against a local server (see its header).

### Page editing (page builder, drafts, publish, history)
- Built. Staff add pages and blog posts at `/admin/pages` and `/admin/posts`. Content is a list of blocks stored in `cms_entries` (`docs/CMS_SPEC.md`); the block types and their checks live in `services/cms/blocks.js`, and each type is drawn by `views/blocks/<type>.ejs`.
- **The page builder** (`views/admin/cms/builder.ejs`, `public/js/admin-builder.js`, `public/css/admin-builder.css`) is a full-window editor: elements on the left, the real page in the middle, Design/Preview and screen sizes in the top bar, Save and Publish on the right.
  - The middle is an `<iframe>` of `/admin/<pages|posts>/:id/canvas`: the public templates with each block wrapped in `.pb-block` (`views/blocks/_list.ejs` when `canvas` is set). After each change the builder posts its blocks there and swaps the new picture in, so staff always see what visitors will get. Nothing is saved by the canvas.
  - That one address may be shown in a frame by our own pages (`frame-ancestors 'self'`); every other page keeps `frame-ancestors 'none'`.
  - Drag a tile onto the page, or click it; select an element to edit it in the left panel; the Layers tab does the same without dragging. Undo/redo, duplicate, delete, and errors from a failed save shown on the element.
  - To add an element type: add it to `BLOCK_TYPES`, add its template in `views/blocks/`, and add an icon and group in `admin-builder.js` (`ICONS`, `GROUPS`).
- **Menus:** the Page tab has "Show in the header menu" and "Show in the footer links" (`cms_entries.show_in_header`, `show_in_footer`). They take effect on Publish. `services/cms/menu.js` gives every public page the links (`res.locals.siteMenu`, kept for 30 seconds): ticked pages go under "More" in the header and into the footer row, and a "Blog" link appears in both once any post is published.
- **Menus screen:** `/admin/menus` (`routes/admin/menus.js`) lists every published page with the same two ticks in one place. Saving there takes effect at once: `menu.setFlags()` changes the two columns and `published_meta` together and the route clears the menu cache. Viewers look; editors and admins save; each changed page gets a `cms_menu_changed` audit row. The links that are always in the menus are written in `top.ejs` and `bottom.ejs` and listed again in `BUILT_IN` in `services/cms/menu.js` for that screen; change both together.
- The earlier form-style editor is still at `/admin/<pages|posts>/:id/classic`.
- Existing site pages (Home, About and so on) are still EJS files; only pages made in the builder are edited there.

### Media library (photos and videos)
- `/admin/media` is one Finder-style list of the 20 photos SRCA sent (`services/photos.js`, flags in `site_photos`) and every upload (`cms_media`). `services/cms/library.js` builds the list, search, filters (kind, people, on/off, source) and sorting; `public/js/admin-media.js` opens an item's details on double-click or Enter (the ⓘ link does the same without scripts, with `?info=`).
- **The on/off switch** (`in_use`): off takes an item out of the page builder's picker. For uploads made since migration `20261205_02_media_library_list` it also hides the item on the public site (`getMediaMap`). Older uploads (`keep_where_used`) and SRCA's photos keep showing wherever they are already used, so switching them off never breaks a live page.
- An item that shows people can only be switched on with consent: recorded consent for uploads, or not withdrawn for SRCA's photos. Editors can mark something as showing people; only admins can unmark it.
- **Videos:** MP4 (H.264) up to 100 MB, kept as uploaded at `uploads/<random>/video.mp4`. `services/cms/mp4.js` reads the file's index (no ffmpeg) and refuses .mov, HEVC and any file with a location in it. Uploads go to a temporary file, not memory. The Video block plays a library MP4 or a YouTube/Vimeo link; photo spots skip a video.
- `.platform/nginx/conf.d/upload_size.conf` raises nginx's 1 MB body limit so photo and video uploads reach the app. `services/securityHeaders.js` allows the `MEDIA_BUCKET` address for images and video.

### Accountability page
- `GET /accountability`. Three parts: where the money goes (the money-flow graphic and a live dashboard), annual reports, and governance documents.
- The dashboard (`services/accountability.js`) reads the database on every visit: gifts from `donations` and APPROVED `field_entries` only. Filters are GET parameters (`year`, `area` = pillar slug); values not on offer are ignored. It shows totals only, never a single gift with a giver. Page styles are in `public/css/accountability.css`, loaded through the `pageCss` render option in `top.ejs`.
- The annual report, registration certificate and trust deed are placeholders marked "To come" until SR&C supplies them.

### Online giving (Stripe)
- Built, **switched off**. Full detail, and the steps to turn it on, in `docs/DONATIONS.md`.
- `/give` (Stripe Checkout), `/give/thanks` and `POST /stripe/webhook` in `routes/public/give.js`; logic in `services/giving.js`; the switch and the gifts at `/admin/giving` (admins only, sidebar group Website).
- Off means: no Stripe key on the server, or no admin has chosen Test or Live. Then `/give` redirects to `/contact?type=donor`, no page links to it, and the security headers are the same as before. With no key, `giving.mode()` reads no table.
- Gifts paid online go in `online_gifts`, **not** `donations`. They are not added to the Accountability totals.
- Estimates on the Give page come from approved field reports on real projects through `results.givingFacts()`. Do not type figures into the page.
- `services/securityHeaders.js` allows `https://checkout.stripe.com` in `form-action` on the Give page only, and only while giving is on.

### Donor update, receipts
- Not started. Each gets its own route and views by the rules above.

## Photos, logo and organization facts

- **Organization facts:** `services/org.js` (name, tagline, vision, values, address, phones, email, founders, registration). Templates read it as `org`. Change a fact there, never in a template.
- **Programs:** `services/programs.js` lists what SRCA does in each area of work, from its company profile.
- **Photos:** `services/photos.js` lists every photo with its size and alt text. Show one with `<%- include('../partials/img', { name: 'work-crew', sizes: '(min-width: 700px) 50vw, 100vw' }) %>`. Wrap it in `<figure class="shot shot--wide">` for rounded corners and a fixed shape.
- **Photo header on a page:** include top with `{ overHero: true }`, then `<%- include('../partials/page-hero', { photo, heading, lead }) %>`. The site header then sits see-through over the photo.
- **Adding a photo:** put the original in `Images/` (not committed), add a line to `tools/photos/build.py` and to `services/photos.js`, and run `python3 tools/photos/build.py`. It resizes, converts to WebP and removes location data.
- **Scroll effects** are automatic: `public/js/site.js` reveals headings, cards and photos as they scroll in. Nothing to add per page.

## SEO

What is in place:
- **Structured data:** `services/seo.js` builds one JSON-LD graph per page. Home has `NGO` and `WebSite`; every other public page has `BreadcrumbList`. Pages with `noindex` get none.
- **Organization facts (NAP):** `services/org.js` holds SRCA's name, address, phone, email and official profiles. The footer and the schema both read it, so they always match. The address, phones and email are SRCA's real ones from its company profile.
- **Breadcrumbs:** a route passes `crumbs: [{ name, path }]` (top level down, without Home). The visible trail and the schema both come from it.
- **Sitemap and robots:** `/sitemap.xml` (with `lastmod` from the newest approved entry) and `/robots.txt` are built in `routes/public/index.js`.
- **One address:** in production, set `CANONICAL_HOST=solomonrise.org` and `SITE_URL=https://solomonrise.org`. Every other host (www., the Beanstalk URL) gets a 301 to it. `/health` answers on any host for the load balancer.
- **Outside sources:** `services/sources.js` lists checked links shown on each pillar page.

- **Link previews:** every page has Open Graph and X card tags with `/img/share/link-preview.jpg` (1200 x 630). A page can pass `shareImage: '/img/...'` to use its own.
- **Share panel:** `views/partials/share.ejs`, on Home and Get involved. X and Facebook open a ready-made post. Instagram and TikTok cannot be drafted from a website: on a phone the button opens the share sheet with `/img/share/story.jpg` (1080 x 1920) and copies the caption; on a computer it saves the image. Include it with `<%- include('../partials/share', { url, heading }) %>`.
- **Share images** are drawn in `tools/share-images/` and rendered with `sh tools/share-images/render.sh` (needs Chrome). Edit the HTML there, not the JPGs.
- **CSS and JS links** carry `?v=` with the server start time, so each deploy reaches visitors despite the week-long cache.

When you add a public page:
1. Pass `title`, `description` and `crumbs` from the route.
2. Add its path to the `paths` list in the sitemap route.
3. Staff and thank-you pages pass `noindex: true` instead.

At launch:
1. Set the production variables above in Beanstalk.
2. Verify the domain in Google Search Console and Bing Webmaster Tools with the HTML tag method; put the codes in `GOOGLE_SITE_VERIFICATION` and `BING_SITE_VERIFICATION`.
3. Submit `https://solomonrise.org/sitemap.xml` in both, and request indexing for the home page.
4. Check the home page in Google's Rich Results Test.
5. Set `GOOGLE_MAPS_API_KEY` in Beanstalk so the impact map shows a Google map. The key must allow `https://solomonrise.org/*` and `https://www.solomonrise.org/*` in Google Cloud. Without a key, or if Google rejects it, the page keeps the built-in island drawing.

## Production settings

Beanstalk environment properties. **Required** ones break the site when missing: a missing `SESSION_SECRET` stopped the app starting and caused a four-minute outage on 2026-12-01. Secrets live in Secrets Manager (`srca/database/app`, `srca/app/secrets`) and are copied onto the environment; never in the repository.

| Setting | Needed | What happens without it |
|---|---|---|
| `NODE_ENV=production` | Required | Development mode: no secure cookies, no caching |
| `RDS_HOSTNAME`, `RDS_PORT`, `RDS_DB_NAME`, `RDS_USERNAME`, `RDS_PASSWORD` | Required | No database |
| `SESSION_SECRET` (32+ characters) | Required | **The app refuses to start** |
| `MFA_ENCRYPTION_KEY` (base64 of 32 bytes) | Required | Staff sign-in fails. Changing it later breaks every existing staff account's authenticator |
| `SITE_URL`, `CANONICAL_HOST` | Required | Wrong links in the sitemap and emails; no redirect to one address |
| `GOOGLE_MAPS_API_KEY` | Optional | Impact map shows the built-in island drawing |
| `CANARY_WEBHOOK_SECRET` | Optional | Uses of the canary AWS key are not received; `/hooks/canarytoken/...` is a 404 (`routes/public/canaryHook.js`) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional | No AI draft replies or chatbot answers |
| `EMAIL_PROVIDER=ses` | Optional | No email is sent. The reply page says so and writes no "sent" note |
| `EMAIL_FROM` = `Solomon Rise & Care <info@solomonrise.org>` | Needed for email | Email stays off even with `EMAIL_PROVIDER=ses` |
| `EMAIL_REPLY_TO` = `info@solomonrise.org` | Optional | Answers go to the sender address |
| `AWS_REGION` = `us-east-2` | Optional | Email uses `us-east-2` anyway |
| `STAFF_NOTIFY_EMAIL` = `info@solomonrise.org` | Optional | No notice to a shared inbox when an inquiry arrives |
| `PUBLIC_BASE_URL` | Optional | Links in staff emails use `SITE_URL` |
| `CANARY_CONTACT_EMAIL` | Optional | No canary contact; the Security page says "Not set up" (`services/canary.js`, `tools/add-canary-contact.js`) |
| `STRIPE_SECRET_KEY` | Optional | Online giving stays off: no Give page, no Give button, `/give` redirects to the inquiry form (`docs/DONATIONS.md`). A key alone does not turn it on; an admin also chooses Test or Live at `/admin/giving` |
| `STRIPE_WEBHOOK_SECRET` | Optional | `/stripe/webhook` is a 404, so Stripe cannot report payments. Only matters once giving is on |
| `ANDROID_CERT_SHA256`, `ANDROID_PACKAGE` | Optional (field app PR) | `/.well-known/assetlinks.json` is not served |
| `MEDIA_BUCKET` | Optional (page editor PR) | Uploaded photos are saved on the server's disk, which is wiped on each deploy |

### Adding the Gemini key

One key turns on both the homepage chatbot (`POST /api/public-chat`) and "Draft with AI" on inquiry pages. Megan hands the key over in person; it is never pasted into chat, an issue, a pull request or the repository.

1. Keep it free: the key's Google project must have **no billing account** linked. Do not click "Set up billing" in AI Studio.
2. In Secrets Manager (us-east-2), open `srca/app/secrets` and add the key `GEMINI_API_KEY` with the value. Leave `GEMINI_MODEL` unset; the code defaults to `gemini-3.8-flash`.
3. In the Elastic Beanstalk console (us-east-2): Environments, the SRCA environment, Configuration, then Edit on the section with **Runtime environment variables**. Add `GEMINI_API_KEY` (Source: Plain text, same value) and Apply. The environment updates in a few minutes.
4. Check: on the home page, open "Ask SRCA" and ask "How did SRCA begin?". A real answer means the key works. "The chat assistant is not set up yet" means the setting is missing; "unavailable right now" means Google rejected the key or the free limit was reached.
5. Check as staff: open an inquiry and use "Draft with AI".

Each teammate tests locally with their own free key in their own `.env`. Free-tier limits are per Google project, not per key.

**Every pull request that reads a new setting says so** under a "Settings" line in its description, and says whether the app refuses to start without it.

Before each deploy, list every setting the code reads and every startup check, and compare with the environment:

```bash
grep -rhoE "process\.env\.[A-Z_][A-Z0-9_]*" --include="*.js" --include="*.ejs" --exclude-dir=node_modules . | sed 's/process\.env\.//' | sort -u
grep -rn "throw new Error" --include="*.js" app.js routes services knexfile.js
```

## Deploying (Elastic Beanstalk, us-east-2)

These files ship with the code and run on every deploy:

| File | What it does |
|---|---|
| `.ebextensions/01-env.config` | Sets `NODE_ENV`, `SITE_URL`, `CANONICAL_HOST` and the `/health` check. The `RDS_*` database settings are set on the environment itself from the Secrets Manager secret `srca/database/app`; see the comment in the file |
| `.platform/hooks/prebuild/00_swap.sh` | Adds 2 GB of swap so `npm install` does not run out of memory on the t3.micro |
| `.platform/hooks/postdeploy/01_migrate.sh` and `.platform/confighooks/postdeploy/01_migrate.sh` | Run `npm run migrate` after a code deploy and after a settings change. Keep the two identical. Seeds are never run automatically |

Compression (gzip) happens in `app.js` with the `compression` middleware, not in nginx. Do not add an nginx gzip file: Beanstalk already sets gzip in its own server block, so a second one stops nginx starting (this caused a short outage on 2026-12-01).

A new migration therefore reaches production on the next deploy with no extra step. To load sample data once, run `npm run seed` by hand (it resets the sample tables).

## Still undecided
- Which external API satisfies IS 403
- Which email service and AI service
- AWS account and region
