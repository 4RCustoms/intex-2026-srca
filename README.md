# SRCA website (INTEX Fall 2026)

One web app for Solomon Rise & Care Association (SRCA): a public site for donors and partners, a staff admin area, and an offline field app for staff in the Solomon Islands.

**Due:** Thu Dec 3, 11:59 PM. **Presentation:** Fri Dec 4.
**Domain:** solomonrise.org

AI agents: read [AGENTS.md](AGENTS.md) before doing anything. Brand rules are in [BRAND_GUIDE.md](BRAND_GUIDE.md). To add a feature, follow [docs/INTEGRATION.md](docs/INTEGRATION.md). The assignment, roles, Trello rules and how agents communicate are in [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md).

## Status

**Built:** public site (Home, About, Our work, pillar pages, Impact map, Businesses, business profiles with progress toward covering costs, Accountability, Get involved, University project board with a team application form, Contact, Privacy), a staff University board (problems, applications, scoring by reviewers, milestones, progress reports and funding release records), homepage Gemini guide grounded in public organization facts, pillars and sample results, inquiry form saving to PostgreSQL, staff login with MFA and roles, CRM inquiry queue and details with notes and contacts, filters, admin CSV export, reversible CRM archives and audit history, decoy URLs that record bot probes on an admin Security page, headline results calculated from approved field entries, an Accountability dashboard with year and area filters that reads gifts and approved field reports live, sitemap with lastmod, robots.txt, NGO/WebSite/BreadcrumbList schema, visible breadcrumbs, single-source NAP, canonical host redirect.

**Built 3 Dec (staff admin, Programs):** Projects (list with field activity, add, edit, mark finished, delete when nothing is linked) and Businesses (latest approved figures per business, edit the public profile). See docs/INTEGRATION.md.

**Real content now in the site** (from SRCA's company profile, founders bio, photos and logo, received 30 Nov): vision, mission, values, programs, who SRCA serves, founders, funding and oversight, legal registration, office address, phones and email. Projects, businesses and all figures are still sample data.

**Field app and review queue:** built, see `docs/FIELD_APP.md`.

**Not built yet:** page editor, email, admin AI triage and draft replies, AWS deployment. The homepage chatbot still needs a server-side Gemini API key. The home page film is a placeholder.
**Admin screens added 3 Dec (Kyle's admin-v2 sidebar):** Impact: Overview by pillar (`/admin/impact`) and Reports for donors with CSV and a print layout (`/admin/reports`); Field Work: All entries (`/admin/entries`); People: Emails, a record of what the site sent, and the wording of the automatic messages (`/admin/emails`); Website: Menus (`/admin/menus`). See `docs/INTEGRATION.md`.

**Not built yet:** page editor, email, admin AI triage and draft replies, university applications with rubric scoring and milestone funding (needs admin), AWS deployment. The homepage chatbot still needs a server-side Gemini API key. The home page film is a placeholder.

Setup steps are in [docs/INTEGRATION.md](docs/INTEGRATION.md#run-it).

## The client

SRCA is a charitable association in the Solomon Islands, founded in 2025, about 115 employees, no web presence. It works on three pillars: education, basic human needs (clean water, shelter), and job creation. For jobs, it starts small businesses and hires community members so they learn to hold a job before running a business themselves.

We cannot ask the client questions this week. Anything we do not know is sample data and is labeled as sample data.

## Who uses it

| User | What they need | Device |
|---|---|---|
| Individual donors | Mission, results, a named person to contact | Phone and desktop, mostly US |
| Institutional funders | Results, governance, a way to submit a proposal | Desktop; they read closely |
| Partners (universities, NGOs, businesses) | Results, partner list, a way to propose an idea | Phone and desktop |
| SRCA board and staff (US) | Manage inquiries, publish updates and results | Desktop, good internet |
| SRCA field staff | Record results, photos and stories | Cheap, low-storage Android phones, sometimes shared; little or no data outside Honiara |

## Team

| Person | Role | GitHub | AI tool |
|---|---|---|---|
| Megan De Graw | Product Owner | megandegraw | Codex, Claude |
| Brook Yeomans | Scrum Master | byeomans3 | Claude |
| Kyle Ledesma | Developer | kylejledesma | Claude |
| Jordan Harris | Developer | 4RCustoms | Claude |

Task owners and time tracking live in [Trello](https://trello.com/b/wyjX5XE7/2026-intex-trello). The IS 401 board is in [FigJam](https://www.figma.com/board/EbGT06XIj3CrwisqskvIjH/2026F-INTEX-Figma-template--Copy-). Team answers to the intake questions live in the [Google Doc](https://docs.google.com/document/d/1md1EpO0Kt0kzgtE2AEHMGYrR021qcjf3kDMg_qMLVuY/edit).

## Decisions made

- **One app.** Public pages, admin and field app are the same Express app. Admin appears after login.
- **Stack is what IS 403 taught:** Node, Express, EJS, Knex, PostgreSQL. No React, Next.js or Tailwind, so every team member can explain every part.
- **No WordPress.** The classes require PostgreSQL and our own code. Staff edit pages through a draft/publish editor in admin instead. WordPress stays in the build-vs-buy comparison for the presentation.
- **Hosting:** AWS Elastic Beanstalk, load balanced across two Availability Zones, PostgreSQL on RDS, credentials from Secrets Manager, HTTPS with HTTP redirect, VPC outside 10.10.0.0/16.
- **Short name on the site is "SR&C"** (Brook, 2 Dec 2026). SRCA's company profile and letterhead use "SRCA", which stays in code names, routes and the repo; visitor- and staff-facing text says SR&C. English only, in plain words. No donate button; giving is handled person to person through the inquiry form.
- **Public chatbot:** Gemini Developer API free tier for answers from public site facts; visitor questions go to Google, are not stored by SRCA, and may be used by Google to improve its products. Giving stays person to person through the inquiry form.
- **Running cost target:** under $200 a month.
- **Search goal:** the site shows up on Google for "Solomon Rise and Care Association" by Friday. Bing is the fallback.

## Build order

Everything in the client's wishlist is marked "build". Work goes in this order so the demo-critical parts are finished first. Anything not finished by Thursday midday becomes a "future work" slide with an honest reason.

**1. Must be solid (target: Wed night)**
- Public pages: Home, About, Our work (one per pillar), Our businesses, Get involved, Contact
- Inquiry form that saves to the CRM, with the inquiry type pre-filled from Get involved
- Staff login with roles (admin, editor, viewer) and MFA
- CRM: statuses, notes, owner, filters, CSV export for admins
- Field app: record entries with photos and GPS offline, sync when back online
- Review queue: only approved entries feed the public numbers
- Impact map from approved entries

**2. Build simply (target: Thu midday)**
- Page editing with drafts, publish and version history
- Consent records for photos and stories, with withdrawal
- Audit log
- Auto-reply and staff notification emails; 5-business-day no-response flag
- AI inquiry triage, AI draft replies, accuracy test on 30 sample inquiries
- Accountability page

**3. Last, if time allows**
- University project board (applications, rubric scoring, milestone funding): built, see `docs/INTEGRATION.md`
- Field app conflict screen (show both versions, staff choose)
- AI donor update from approved entries
- Receipts pages with QuickBooks (our own idea; the client has not asked for it)
- Extras: data-saver indicator, printable impact summary, partner wall, board dashboard, self-sustaining chart, public results changelog

**The three things that must work in the live demo:** the inquiry form into the CRM, the field app in airplane mode, and editing a page in admin.

## Rules the whole build must meet

- Any page used in the Solomon Islands is under 1 MB on first load and readable within 5 seconds on slow 3G.
- Field acceptance test: 10 entries with photos in airplane mode, reconnect, all 10 appear in admin, none lost, none duplicated.
- Public numbers are calculated from approved field entries and show an as-of date. Nobody types a result into a page.
- WCAG 2.2 AA.
- A person approves every AI output before it leaves SRCA. No beneficiary personal information and no photos without consent go to an AI service.

## Folders

One owner per folder (owners are assigned in Trello). Do not edit another owner's folder without asking them.

| Folder | What goes there |
|---|---|
| `routes/public`, `views/public` | Public site |
| `routes/admin`, `views/admin` | Admin area and CRM |
| `routes/field`, `views/field`, `public/field` | Field app |
| `views/partials`, `public/css` | Shared layout and styles |
| `db/` | Knex migrations, seeds, the SQL create-and-populate script |
| `services/` | Email, AI, image resizing |
| `infra/` | CloudFormation template, Beanstalk config |
| `docs/` | Admin guide, runbook, handoff documents |

## Still open

- AWS account, region and who has console access
- DNS for `solomonrise.org` is in Route 53. The `info@solomonrise.org` mailbox stays at Network Solutions. The zone has no MX, SPF or DMARC records yet, so that mailbox cannot receive and our email is not trusted until someone adds them: the checklist is in `docs/INTEGRATION.md` under "Email"
- Which logo direction is final, and adding the files to this repo
- Whose server-side Gemini API key will be used
- Which external API satisfies IS 403
- Who writes the 30 sample inquiries (a person, not the model being tested)
- Whether a public, indexed site under SRCA's name needs a "student prototype" note. Until answered, the footer carries one.
- This repo is private on a free account, so GitHub cannot enforce the pull-request rule. Follow it anyway.

## How we work

1. Pick a Trello card and clock in on it.
2. Branch from `main`: `feature/short-name`.
3. Open a pull request that names the Trello card. One teammate reviews. Anyone can merge.
4. Never push straight to `main`.

## If something looks wrong

Follow [docs/INCIDENT_RESPONSE.md](docs/INCIDENT_RESPONSE.md): one page on what counts as an incident, the first 15 minutes, what not to do and who to tell.

## Security checks

- **npm audit** runs on every pull request (GitHub › Actions › "Security checks"). A red X means a package the live site uses has a known high or critical advisory: update it before merging. Run it yourself with `npm audit --omit=dev`.
- **Dependabot** (`.github/dependabot.yml`) opens a pull request each week when a package or GitHub Action has a newer version. Review and test those like any other PR.
- **Dependabot alerts** must be switched on once by the repo owner: Settings › Code security › Dependabot alerts. Secret scanning is not available for private repositories on GitHub's free plan, so never commit `.env` or keys.

## AI disclosure

AI tools (Claude Code, Codex) are used for planning, code and documentation. The team reviews, tests and is responsible for everything here. A full statement goes in the final submission.
