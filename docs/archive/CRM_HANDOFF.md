# CRM and admin: how to connect to the site and database

For Kyle and his agent. Read with `AGENTS.md` and `docs/INTEGRATION.md`. Written 1 Dec 2026 from the state of `main` after PRs #11 to #17.

## 1. Where the site runs

| | Development | Production |
|---|---|---|
| Address | `http://localhost:3000` | https://solomonrise.org (live) |
| Database | Shared Supabase project `Intext` (dev only) | AWS RDS PostgreSQL 17, `srca-db`, us-east-2, private |
| How the app finds it | `DATABASE_URL` + `DATABASE_SSL=true` in `.env` | `RDS_HOSTNAME`, `RDS_PORT`, `RDS_DB_NAME`, `RDS_USERNAME`, `RDS_PASSWORD` set on the Beanstalk environment from the Secrets Manager secret `srca/database/app` |
| Hosting | your laptop | Elastic Beanstalk app `srca`, environment `srca-prod`, Node 22, t3.micro, behind a load balancer |

**Supabase and RDS are separate databases.** Nothing syncs between them. Anything you test on Supabase is not on the live site.

## 2. Connecting to the database

- **Use the existing connection.** `db/knex.js` exports one shared Knex pool; `knexfile.js` picks `DATABASE_URL` or the `RDS_*` variables. Import `db/knex`; never open a second pool or hard-code a connection.
- **Supabase connection string** (in your own `.env`, never committed):
  ```
  DATABASE_URL=postgresql://postgres.sbbkcwpbpfirhewytfqq:PASSWORD@aws-2-us-east-1.pooler.supabase.com:5432/postgres
  DATABASE_SSL=true
  ```
  - Use this pooler address. The `db.sbbkcwpbpfirhewytfqq.supabase.co` address on the Supabase screen only works on IPv6 networks and fails on most Wi-Fi with "host not found".
  - Get the password from Jordan in person. Symbols in it must be percent-encoded (`#` is `%23`, `@` is `%40`, `/` is `%2F`), or the line breaks.
- **Local database instead:** `createdb srca_dev`, then `DATABASE_URL=postgres://localhost:5432/srca_dev` and `DATABASE_SSL=false`.

## 3. Tables the CRM uses today

| Table | Key columns | Notes |
|---|---|---|
| `contacts` | `contact_id`, `email` (unique), `full_name`, `phone`, `organization`, `country`, `state_region`, `newsletter_opt_in`, `created_at` | One row per email address. A repeat submitter updates their row, never duplicates it |
| `inquiries` | `inquiry_id`, `contact_id`, `inquiry_type`, `giving_range`, `university_program`, `message`, `consent_to_contact`, `source_page`, `status`, `created_at` | `status` is one of `new`, `contacted`, `in_conversation`, `partner_donor`, `closed` (a check constraint) |
| `inquiry_pillars` | `inquiry_id`, `pillar_id` | Multi-select answers. Filter by pillar through this table |
| `inquiry_support_types` | `inquiry_id`, `support_type` | `funding`, `student_projects`, `mentoring`, `expertise`, `in_kind` |
| `pillars` | `pillar_id`, `slug`, `name` | Three areas of work. Real content, not sample |
| `field_entries` | `entry_id` (UUID), `project_id`, `entry_type`, `review_status`, figures, `note`, `story_title` | For the review queue: approving sets `review_status = 'approved'` |
| `projects`, `university_problems` | | Projects and businesses; the university board |

**Labels:** inquiry types, support types, giving ranges and countries are defined once in `services/inquiryForm.js` (`INQUIRY_TYPES`, `SUPPORT_TYPES`, `GIVING_RANGES`, `COUNTRIES`). Import them for CRM filters and labels; do not retype them.

## 4. How an inquiry reaches the CRM

`POST /contact` in `routes/public/index.js`, in this order:

1. Rate limit: 5 posts per 15 minutes per visitor.
2. Honeypot field `website`: if filled, quietly redirect, save nothing.
3. Time trap `opened_at`: under 5 seconds, or missing, is treated as a bot (your #11).
4. Server-side validation (`services/inquiryForm.js`).
5. One transaction: upsert `contacts` by email, insert `inquiries`, then `inquiry_pillars` and `inquiry_support_types`.
6. `services/email.js` sends the auto-reply and staff notice (your #12). `deliver()` still only logs; in production it logs the subject only.
7. Redirect to `/contact/thanks`.

The CRM reads and updates these same rows. It needs no copy of the data.

## 5. Changing the database

- **New migration file every time**, in `db/migrations`, named after the latest one (currently `20261201_03_story_titles.js`). Never edit a merged migration.
- Put `[schema]` at the start of the pull request title.
- **Production runs migrations automatically** on every deploy and every settings change (`.platform/hooks/postdeploy/` and `.platform/confighooks/postdeploy/`). No manual step on RDS.
- **On Supabase, run `npm run migrate` yourself** after your PR merges, then turn on row level security for each new table in the Supabase dashboard. Supabase exposes tables through its own public API; RLS with no policies blocks that, and our app is unaffected because it connects as the table owner.
- **Never run `npm run seed` on Supabase or production.** The seed truncates `contacts`, `inquiries` and every other table before inserting sample data. To add sample rows for a new table, insert them on their own.

Columns the CRM still needs (none exist yet):

- `users` table: email, password hash, role (`admin`, `editor`, `viewer`), MFA secret.
- `inquiries.owner_user_id` and a first-response timestamp (for the 5-business-day flag).
- `inquiry_notes` and extra contacts per record.
- An audit log table: who changed or exported what, and when.

## 6. Plugging the admin area into the app

- **Own router and views:** `routes/admin/index.js` and `views/admin/`. Mount it in `app.js` above the 404 handler with one line: `app.use('/admin', require('./routes/admin'));`. `/login` can live in the same router or its own.
- **Every admin render passes `noindex: true`**, plus `title` and `description`. `/admin`, `/login` and `/field` are already blocked in `robots.txt`.
- **Check the role on the server** in every admin route (a `requireRole('editor')` middleware), not just by hiding links.
- **Logged-in header link:** set `res.locals.user` in `app.js` after the session middleware. The agreed behaviour is that an "Admin" link appears in the header once logged in; add it in `views/partials/top.ejs` (keep the change small and call it out in the PR).
- **CSV export:** admins only, and write an audit log row each time.

## 7. Sessions, cookies and security

- `app.js` already has `app.set('trust proxy', 1)`, because the load balancer sits in front. With that set, `cookie: { secure: true }` works in production.
- Session cookie: `httpOnly`, `secure` in production, `sameSite: 'lax'`. Only change data on POST.
- **New environment variables** (a session secret, email keys) go in `.env.example` without values, in your own `.env`, and must be added to the Beanstalk environment by Jordan or the IS404 session. Never commit a value.
- Ask Jordan before adding any npm package (`express-session`, a session store, an MFA library). Say what it is for. For storing sessions in Postgres, a store that uses the existing database is better than memory, which loses everyone's login on each deploy.
- Never put passwords, keys or connection strings in code, PRs, issues or chat.

## 8. Look and layout

- Admin pages use the same colors and font (CSS variables in `public/css/site.css`) but **no photos, no scroll effects and no see-through header**. Staff need speed.
- `views/partials/top.ejs` and `bottom.ejs` include the public menu and footer. An admin layout of its own (or a flag that hides the public menu) is fine.
- `public/js/site.js` adds a fade-in to `.section h2`, `.card`, `.rows > li`, `.facts` and similar classes on every page that loads it. For a fast admin screen, use your own class names or don't load `site.js` on admin pages.
- Admin-only styles go in `public/css/admin.css`. Link it with `?v=<%= assetVersion %>` like `site.css`, or browsers keep the old file for a week after a deploy.

## 9. Things that already exist, so don't rebuild them

- Public numbers come only from `services/results.js`, from approved `field_entries`. When the review queue approves an entry, the public pages update on the next load. Do not calculate public figures anywhere else.
- Organization facts (address, phones, email) are in `services/org.js`.
- `/health` returns 200 for the load balancer; leave it unauthenticated.

## 10. Still undecided

- Email service: SES fits, since the site is on AWS. SPF, DKIM and DMARC records go in the Route 53 zone for `solomonrise.org`.
- Which AI service for inquiry triage and draft replies.
- The live database has no sample data yet; whether to seed it once is Jordan's call.
