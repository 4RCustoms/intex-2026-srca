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

The shared database already has both migrations so far (`20261130_01` and `20261201_01`) and the sample data, as of 30 Nov. If you add a migration, run `npm run migrate` against it after your pull request merges.

Supabase also publishes tables through its own web API. Every table there has row level security turned on with no policies, which blocks that API; our app connects as the table owner and is not affected. **A table created by a new migration does not get this automatically.** After migrating the shared database, turn it on for the new table in the Supabase dashboard, or contact form data could be read by anyone.

## Tables

| Table | Key | Notes |
|---|---|---|
| `pillars` | `pillar_id` | The three areas of work. `slug` is used in URLs. |
| `projects` | `project_id` | Projects and businesses together; `kind` is `project` or `business`. Has `latitude`, `longitude`, `province`. |
| `field_entries` | `entry_id` (UUID made on the phone) | `entry_type`: `visit`, `people_served`, `business_metrics`, `story`, `school_report`. `review_status`: `pending`, `approved`, `rejected`. `business_metrics` reports carry `monthly_revenue` and `monthly_costs`; the business pages use both for progress toward covering costs. `school_report` entries carry `students_enrolled` (latest report per project counts) and `tuition_paid` in SBD (every report adds up); the Education page shows both, with tuition converted to US dollars at the fixed `SBD_PER_USD` rate in `services/results.js`. Approved `story` entries with a `story_title` appear on `/success-stories`, which only the pillar pages link to. |
| `university_problems` | `problem_id` | Open problems on the university project board. `status`: `open`, `team_selected`, `closed`. |
| `contacts` | `contact_id` | One row per email address. |
| `inquiries` | `inquiry_id` | Belongs to a contact. `status`: `new`, `contacted`, `in_conversation`, `partner_donor`, `closed`. |
| `inquiry_pillars` | (`inquiry_id`, `pillar_id`) | Multi-select answers |
| `inquiry_support_types` | (`inquiry_id`, `support_type`) | Multi-select answers |

This schema is a starting point. The IS 402 normalization may change it. Change tables with a **new** migration file and tell the team in your PR; do not edit a merged migration.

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

## Where each feature connects

### Login, roles and MFA
- Nothing exists yet. No sessions, no `users` table.
- Add `express-session` in `app.js` before the routers, a `users` table (role: `admin`, `editor`, `viewer`), and a `requireRole('editor')` middleware in `routes/admin/`.
- When logged in, set `res.locals.user` in `app.js` so `top.ejs` can show the Admin link. This is the "new tab appears after login" the team agreed on.
- `/admin`, `/field` and `/login` are already blocked in `robots.txt`.

### CRM
- Inquiries arrive in `contacts` and `inquiries` from `POST /contact`. The CRM reads and updates those tables; it does not need its own copy.
- Statuses already exist in `inquiries.status`. Still to add by migration: owner (`owner_user_id`), notes table, extra contacts, first-response timestamp for the 5-business-day flag.
- Filters by type, status and pillar join through `inquiry_pillars`. Labels for types come from `services/inquiryForm.js`; import them instead of retyping.
- CSV export: admins only, and write an audit log row.

### Email (auto-reply and staff notification)
- Connect in `routes/public/index.js`, in `POST /contact`, right after the transaction and before the redirect.
- Built: `services/email.js` sends an auto-reply and a notice to the `STAFF_NOTIFY_EMAIL` inbox from `POST /contact`. A failed email is logged and does not lose the inquiry.
- Still to do: the real send (only `deliver()` in `services/email.js` changes; today it writes to the server log), and notifying the inquiry's owner once staff accounts exist.

### AI triage and draft replies
- Same connection point as email, or a button in the CRM. Put calls in `services/ai.js`.
- Store suggestions in their own table with the staff override beside them. Never send anything automatically. Send no beneficiary personal information.
- If the AI service is down, the inquiry is saved as normal with no suggestion.

### Field app
- Mount at `/field`. Service worker goes at `public/sw.js`.
- Sync endpoint: `POST /field/api/entries`, JSON, inserts into `field_entries` with the `entry_id` the phone created, using `.onConflict('entry_id').ignore()`. That is what makes a retried sync safe.
- New entries are always `review_status = 'pending'`.
- Still to add by migration: photos table with consent fields, `recorded_by` user, and a version column for the conflict screen.
- `app.js` limits form bodies to 20 kb. Photo uploads need their own route with a file-upload parser and a larger limit.

### Review queue
- Lives in admin. Approving sets `field_entries.review_status = 'approved'`.
- That is the only step needed for public numbers to update. `services/results.js` reads approved rows on every page load.
- **Do not calculate public figures anywhere else.** If you need a new figure, add a function to `services/results.js`.

### Impact map
- `GET /impact-map`. Data comes from `results.mapPlaces()`: projects with at least one approved field entry. Approving an entry in the review queue is all it takes for a place to appear.
- No map library. The islands are a static image, `public/img/solomon-islands.svg`; `services/map.js` turns latitude and longitude into a position on it. Change both together if the frame changes.

### University project board
- `GET /university-projects` lists rows from `university_problems`. "Apply" opens the inquiry form with the type, area, support type and a message outline filled in (`/contact?type=university&problem=<slug>`).
- Still to build in admin: adding and closing problems, an applications table, rubric scoring by reviewers, milestones with funding released at each, and progress reports.

### Page editing (drafts, publish, history)
- Page copy currently sits in the EJS files. Pillar text is already in the `pillars` table.
- The editor needs a content table (page, block, draft text, published text, version) and the public views then read published text from it.

### Accountability page
- `GET /accountability`. Spending shares, the annual report and governance documents are placeholders marked "To come". When the page editor exists, staff should be able to upload the PDFs and enter the shares.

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

## Deploying (Elastic Beanstalk, us-east-2)

These files ship with the code and run on every deploy:

| File | What it does |
|---|---|
| `.ebextensions/01-env.config` | Sets `NODE_ENV`, `SITE_URL`, `CANONICAL_HOST`, the `/health` check, and the `RDS_*` database settings, read from the Secrets Manager secret `srca/database/app` at deploy time |
| `.platform/hooks/prebuild/00_swap.sh` | Adds 2 GB of swap so `npm install` does not run out of memory on the t3.micro |
| `.platform/hooks/postdeploy/01_migrate.sh` | Runs `npm run migrate` after each deploy. Seeds are never run automatically |
| `.platform/nginx/conf.d/gzip.conf` | Compresses pages, CSS and JS before they are sent |

A new migration therefore reaches production on the next deploy with no extra step. To load sample data once, run `npm run seed` by hand (it resets the sample tables).

## Still undecided
- Which external API satisfies IS 403
- Which email service and AI service
- AWS account and region
