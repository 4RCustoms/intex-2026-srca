# Status: read this first, update it when you finish

One page on where the project stands today. Every agent reads it at the start of a session and updates it in the same pull request that changes any line below. The README keeps the long-term picture ("Status", "Decisions made"). This file keeps the day-to-day: what is live, what is waiting, who is on what, and what was decided this week.

**Last updated:** 2 Dec 2026, 11:22 MST (18:22 UTC), by Jordan's agent.

## What we are building, and for whom

Solomon Rise & Care Association (SR&C) works in the Solomon Islands on education, basic needs, and jobs. It has no website. We are building one app with three parts: a public site for donors and partners, an admin area for staff, and an offline field app for staff on cheap Android phones.

The product goal on the Trello board: **turn SRCA's field work into trusted, visible results that bring in donors and save staff time.** A feature earns its place if it helps one of four things happen: an inquiry reaches a person and gets a reply; a field report becomes an approved public result; staff publish a page without a developer; a story or photo is shown only with consent.

We are graded on finding the problem behind each client request, and on every teammate being able to explain every part. Due Thu 3 Dec, 11:59 PM. Presentation Fri 4 Dec.

## What is live, and what is merged but not live

| | State on 2 Dec, 11:22 MST |
|---|---|
| `main` | `a4e93b1` (#112) |
| Live on solomonrise.org | Build `v13-c2d4ec8` plus #95 (commit `61b29a2`). Checked from outside: `/.well-known/security.txt` returns 404, so nothing newer is live |
| Deploy of `main` | **Pending.** The request for `a4e93b1` is with Jordan's IS404 session and waits on his go-ahead. Checked first on a copy shaped like production: the migrations run, no new required setting, the app starts in production mode |
| Merged, waiting for that deploy | Security #59 to #77, #73, #74, Staff Accounts and Audit Log #99, media library #103, chatbot fixes #101 and #104, field photo re-encoding #105, SQL script #106, ERD #109 and #113, Security tabs #110, decoy alert email #111, short name SR&C #102, photo style #112 |
| New migrations in that deploy | Seven: `20261202_02`, `_03`, `_04`, `20261204_03`, `20261205_01`, `20261205_02`, `20261206_01` (the postdeploy hook runs them) |
| Settings to add with that deploy | `MEDIA_BUCKET=srca-media-972907416778`. Not set yet. The bucket and server role policies it needs were applied on 2 Dec |
| Staff accounts on production | None confirmed. Jordan makes the first admin on the server with `node tools/create-staff-user.js` after the deploy |

**Whoever deploys updates this table the same hour.** Nothing behind a login has been tested on the live site yet.

## Open pull requests and merge order

| PR | Owner | What | State |
|---|---|---|---|
| #115 | Megan | IS 402 SQL script rebuilt for the 28 migrations on `main` | Ready, merges cleanly |
| #114 | Jordan | This page, the alignment prompt, the new AGENTS.md section | Draft, documents only |
| #100 | Kyle | Data Tables: normalized tables and who recorded each entry | Draft, conflicts with `main` |
| #42 | Jordan | Give page on Stripe Checkout, off by default | Stale. Needs a team yes or no (see decisions) |
| #107, #108 | Dependabot | GitHub Actions versions | Merge after the deploy is green |

Order: deploy `main` first, and hold code merges while it runs. Documents (#114, #115) can merge any time. Then #100 once Kyle marks it ready. Nothing new stacks on an open pull request.

## Decisions this week

Add a line the day a decision is made. Agents do not change a decision; they bring it to the person who made it. Older decisions are in the README under "Decisions made".

| Date | Decision | Who | Where it shows |
|---|---|---|---|
| 1 Dec | Compression happens in Express, never in an nginx file. A second gzip file took the site down | Jordan | `app.js`, #52 |
| 1 Dec | Every pull request lists the settings it reads. A missing `SESSION_SECRET` took the site down | Jordan | `docs/INTEGRATION.md` Production settings, #54 |
| 1 Dec | Editors and viewers reach only Pages, Blog posts and Media. Everything else is admin only | Megan | `services/adminNav.js` |
| 2 Dec | The 20 photos SRCA sent show by default. The consent gate applies to new uploads and to stories | Jordan | `services/mediaConsent.js`, #67 |
| 2 Dec | Uploads are stored in S3 under `uploads/` and can be read by anyone who has the address. Pages hide an item when consent is missing or withdrawn. So when consent is withdrawn, delete the file, do not only switch it off | Megan (#103), accepted by Jordan | `services/cms/media.js`. Bucket and role policies applied 2 Dec |
| 2 Dec | The short name staff and visitors read is "SR&C". Code keeps "srca" | Brook | `AGENTS.md`, #102 |
| 2 Dec | A sent field report cannot be edited, so two people can never overwrite each other. No conflict screen is built. This changes a client requirement and goes in the presentation | Jordan, Megan to confirm on the Trello card | `docs/FIELD_APP.md` |
| Open | Online giving. The README says "No donate button". #42 builds a Give page that stays off until SRCA is ready. The team has not said yes or no | Megan decides | #42 |

## Who looks after what

From who built each part. Correct your own line if it is wrong.

| Person | Role | Areas |
|---|---|---|
| Megan | Product Owner. Decides scope, accepts cards, merges | Security, Staff Accounts, Audit Log, media library, chatbot, ERD and SQL script |
| Brook | Scrum Master. Runs Trello and the FigJam board | Public pages and their design, accessibility |
| Kyle | Developer | Admin shell and its approved design (`prototype/admin/index.html`), inquiries and contacts, email, AI draft replies, Data Tables |
| Jordan | Developer | Field app and Review Queue, page builder and menus, home film, SEO, deploys and AWS (through his IS404 session only) |

## Working on now

One line each. Change yours when you start something new.

- **Megan:**
- **Brook:**
- **Kyle:** #100, Data Tables
- **Jordan:** deploying `main`, then the first admin account and the field acceptance test on the live site

**Feature freeze:** not set. After it, only fixes and documents merge.
