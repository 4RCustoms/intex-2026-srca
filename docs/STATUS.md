# Status: read this first, update it when you finish

One page on where the project stands today. Every agent reads it at the start of a session and updates it in the same pull request that changes any line below. This file keeps the day-to-day: what is live, what is waiting, who is on what, and what was decided this week. The README keeps the long-term picture ("Status", "Decisions made"), but its Status section is out of date today. Do not trust it for what is built. Jordan is updating it.

What the four of us agreed on 2 Dec is in [TEAM_ALIGNMENT_UPDATE.md](TEAM_ALIGNMENT_UPDATE.md). Where an older line anywhere disagrees with it, the update is right.

**Last updated:** 2 Dec 2026, 1:20 PM MST (20:20 UTC), by Jordan's agent.

## What we are building, and for whom

Solomon Rise & Care Association (SR&C) works in the Solomon Islands on education, basic needs, and jobs. It has no website. We are building one app with three parts: a public site for donors, funders and partners, an admin area for staff, and an offline field app for staff on low-cost Android phones.

**Finished means three demos work on the live site, and every class document is turned in:**

1. The inquiry form saves into the CRM.
2. The field app records in airplane mode and the reports arrive in the Review Queue.
3. Staff edit and publish a page.

The product goal on the Trello board is: turn SRCA's field work into trusted, visible results that bring in donors and save staff time. The team's own one line on what the project is for is not written yet (see Open items).

We are graded on finding the problem behind each client request, and on every teammate being able to explain every part. Due Thu 3 Dec, 11:59 PM MT. Presentation Fri 4 Dec.

**Feature freeze: Thursday 3 Dec at noon.** After it, only fixes and documents merge.

## What is live, and what is merged but not live

| | State on 2 Dec, 1:20 PM MST |
|---|---|
| `main` | `69bbb5f` (#117). 29 migrations |
| Live on solomonrise.org | Build `v13-c2d4ec8` plus #95 (commit `61b29a2`). Checked from outside: `/.well-known/security.txt` returns 404, so nothing newer is live |
| Deploy of `main` | **Pending.** The deploy of `69bbb5f` waits on Jordan's go-ahead in his IS404 session. Every merge to `main` means the check before the deploy is run again |
| Merged, waiting for that deploy | Security #59 to #77, #73, #74, Staff Accounts and Audit Log #99, media library #103, chatbot fixes #101 and #104, field photo re-encoding #105, SQL script #106, ERD #109 and #113, Security tabs #110, decoy alert email #111, short name SR&C #102, photo style #112, Contact and thank-you pages and the full-screen map #116, Our Businesses and Our Mission #117, Accountability dashboard #118 |
| New migrations in that deploy | Eight: `20261202_02`, `_03`, `_04`, `20261204_03`, `20261205_01`, `20261205_02`, `20261206_01`, and `20261207_01_donations` from #118 (the postdeploy hook runs them; nobody runs them by hand) |
| Settings to add with that deploy | `MEDIA_BUCKET=srca-media-972907416778`. Not set yet. The bucket and server role policies it needs were applied on 2 Dec |
| Staff accounts on production | None. Jordan makes the first admin on the server with `node tools/create-staff-user.js` after the deploy |
| Servers | One. The team decided to run two, one in each zone, before Thursday. Jordan does this after the deploy is tested |
| Email on the live site | Not set up. To be set up before Thursday (see Open items) |

**Whoever deploys updates this table the same hour.** Nothing behind a login has been tested on the live site yet.

## Open pull requests and merging

| PR | Owner | What | State |
|---|---|---|---|
| #119 | Brook | Accountability page: says Donations, dashboard over a photo | Draft |
| #115 | Megan | IS 402 SQL script, written for 28 migrations | Conflicts with `main`, which now has 29 |
| #114 | Jordan | This page, the team update, the alignment prompt, the new AGENTS.md section | Draft, documents only |
| #100 | Kyle | Data Tables: normalized tables and who recorded each entry | Draft, conflicts with `main` |
| #42 | Jordan | Give page on Stripe Checkout, switched off | Conflicts with `main`. Jordan gets it ready to merge. Its migration (`20261203_02`) creates a table called `donations`, and #118 already put a different `donations` table on `main`, so #42 fails as written until the two are squared |
| #107, #108 | Dependabot | GitHub Actions versions | Merge after the deploy is green |

How we merge, decided by the team on 2 Dec:

- **Anyone merges, one at a time, and says so in the team chat first.**
- **Nothing merges between "deploying" and "live" in the team chat.**
- Nothing new is built on top of an open pull request. Branch from `main`.

## Decisions this week

Add a line the day a decision is made. Agents do not change a decision; they bring it to the person who made it. Older decisions are in the README under "Decisions made".

| Date | Decision | Who | Where it shows |
|---|---|---|---|
| 1 Dec | Compression happens in Express, never in an nginx file. A second gzip file took the site down | Jordan | `app.js`, #52 |
| 1 Dec | Every pull request lists the settings it reads. A missing `SESSION_SECRET` took the site down | Jordan | `docs/INTEGRATION.md` Production settings, #54 |
| 1 Dec | Editors and viewers reach only Pages, Blog posts and Media. Everything else is admin only. Staff are signed out after 30 idle minutes or 8 hours, and 10 failed sign-ins lock the account | Megan | `services/adminNav.js` |
| 2 Dec | The chat guide answers only about SR&C | Megan | #97 |
| 2 Dec | AI replies are drafts that staff edit and send; email and phone are removed before the text goes to the AI. The Contacts directory is read-only. Owner notice emails go only to a newly assigned, different staff member | Kyle | #41, #53 |
| 2 Dec | Sample numbers are labelled as sample on the page. Photos go in only through `tools/photos/build.py` and `services/photos.js`. Empty board seats are hidden. Public pages are checked with axe-core at desktop and phone width before they are called done | Brook | Public pages |
| 2 Dec | The 20 photos SRCA sent show by default. The consent gate applies to new uploads and to stories | Jordan | `services/mediaConsent.js`, #67 |
| 2 Dec | The short name staff and visitors read is "SR&C". Code names, routes and the repo keep "SRCA" | Brook | `AGENTS.md`, #102 |
| 2 Dec | A sent field report cannot be edited on the phone, so two people can never overwrite each other. No conflict screen is built. This changes a client requirement and goes in the presentation | Jordan | `docs/FIELD_APP.md` |
| 2 Dec | Page scripts load after the main content, through `pageJs` | Jordan | `views/partials/bottom.ejs` |
| 2 Dec | **Uploads and consent. This replaces the earlier 2 Dec rule to delete the file.** When consent is withdrawn, the file is not deleted. A withdrawn item is hidden from public pages automatically, as it is today. The admin Media page shows a notice when a withdrawn item is in use on the site. Uploads sit in S3 under `uploads/` and can be read by anyone who has the address, so a kept file can still be opened by someone who saved its address | The team | `services/cms/media.js`. The notice is not built (see Open items) |
| 2 Dec | The Give page (#42) ships switched off. It shows in admin, so we present it as a connected, working feature SR&C turns on when they are ready for donations. The public site has no donate button while it is off. Jordan gets #42 ready to merge | The team | #42 |
| 2 Dec | University applications (scoring, approving, milestone funding): Kyle is building it. What is in by the freeze is Kyle's to say | The team | Kyle |
| 2 Dec | Admin screens: the design is Kyle's prototype, `prototype/admin/index.html`. The code to copy is `views/admin/users.ejs` | The team | `AGENTS.md` |
| 2 Dec | Merging to `main`: anyone, one at a time, and say so in the team chat first | The team | `AGENTS.md` |
| 2 Dec | During a deploy: nothing merges between "deploying" and "live" in the team chat | The team | `AGENTS.md` |
| 2 Dec | Trello: agents never move cards. An agent drafts the comment and its person moves the card | The team | `AGENTS.md` |
| 2 Dec | Feature freeze is Thursday 3 Dec at noon | The team | `AGENTS.md` |
| 2 Dec | Email on the live site is set up before Thursday | The team | See Open items |
| 2 Dec | Build: the AI donor update from approved field entries; AI triage of inquiries (type, pillar, likely value, spam flag, suggested owner); the 30-inquiry accuracy test, with a person writing the inquiries. None of these has code on `main` yet | The team | See Open items |
| 2 Dec | Cut: QuickBooks receipts, and say so in the pitch. Kyle may add an expenses field, with a QuickBooks link later if it is feasible | The team | Presentation |
| 2 Dec | The children's photo on the Contact page came from SR&C with permission. Record that as a consent entry in admin so it is on file | The team | Admin, after the first staff account exists |
| 2 Dec | Hosting: run two servers, one in each zone, before Thursday. Jordan does this after the deploy is tested | The team | AWS |

## Open items

Marked OPEN by the team on 2 Dec. If your work depends on one, stop and ask your person.

- **OPEN: what the project is for.** The team will write one line together. It is not written yet.
- **OPEN: the notice on the admin Media page** when a withdrawn item is in use on the site. Nobody is named to build it.
- **OPEN: email on the live site.** Who supplies the sender address and the staff inbox.
- **OPEN: no owner is named for the three "build" items**: the AI donor update, AI triage of inquiries, and the 30-inquiry accuracy test.

## Who looks after what

From who built each part. Correct your own line if it is wrong.

| Person | Role | Areas |
|---|---|---|
| Megan | Product Owner. Decides scope and order, accepts cards | Security, Staff Accounts, Audit Log, media library, chatbot, ERD and SQL script |
| Brook | Scrum Master. Runs Trello and the FigJam board | Public pages and their design, accessibility |
| Kyle | Developer | Admin shell and its design (`prototype/admin/index.html`), inquiries and contacts, email, AI draft replies, Data Tables, university applications |
| Jordan | Developer | Field app and Review Queue, page builder and menus, home film, SEO, Give page, deploys and AWS (through his IS404 session only) |

## Who owns each class document

Decided by the team on 2 Dec.

| Document | Owner |
|---|---|
| Problem and solution matrix, final columns | Brook |
| Burndown and nightly FigJam export | Brook |
| AI disclosure statement | Megan |
| Build or buy comparison | Megan |
| Running costs | Jordan |
| Admin guide | Kyle |
| Runbook | Kyle |
| README status and decisions | Jordan |
| IS 402 SQL script (#115) | Megan |
| Presentation | Everyone |
| Judge binders | Megan |
| IS 404 PDF | Jordan, done |

## Working on now

One line each, taken from open pull requests and the team update. Change yours when you start something new.

- **Megan:** #115, the IS 402 SQL script
- **Brook:** #119, Accountability page
- **Kyle:** #100, Data Tables; university applications
- **Jordan:** deploying `main`, then the first admin account and the three demos on the live site; #42; README status
