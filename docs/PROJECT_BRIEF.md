# Project brief: the assignment, who does what, and how we communicate

Read this once before your first task. It holds what the assignment requires and how the team works. What we decided and what is built are in [PLAN.md](PLAN.md); coding rules are in [AGENTS.md](../AGENTS.md); where features connect is in [INTEGRATION.md](INTEGRATION.md).

## 1. The assignment in short

INTEX Fall 2026 (BYU IS core, sponsored by KPMG). Client: Solomon Rise & Care Association (SRCA). Build three things as one product:

1. A **public site** for donors, funders and partners.
2. An **admin site** for SRCA staff.
3. An **offline field app** for staff in the Solomon Islands.

The client wrote a wishlist of solutions. We are graded on finding the problem behind each request and choosing the best answer, which may differ from what he asked for. Every change to his requirements must be explained in the presentation.

**Dates:** everything due Thu Dec 3, 11:59 PM. Presentation Fri Dec 4 (20 minutes plus 5 of questions). Every team member must be able to explain every part of the system.

## 2. What the client asked for

### Public site
- **Home:** mission, pillars, headline results, leading photos.
- **About:** history, board and leadership, legal status, current partners.
- **Our work:** one page per pillar with goals, projects, photos, success stories, results.
- **Impact map:** map of projects and businesses with photos and details, fed by approved field entries.
- **Our businesses:** one profile each: what it does, people employed, start date, progress toward self-sustaining.
- **Accountability:** where the money goes, annual reports, governance documents.
- **Get involved:** separate paths for donors, universities and businesses, each ending at the inquiry form with the type filled in.
- **University project board:** open problems for student teams; teams apply; reviewers score against a rubric in admin; approved teams get funding released at milestones with progress reports.
- **Contact:** named contact people and the inquiry form.

### Admin site
- Staff login with MFA and three roles: admin, editor, viewer.
- **CRM:** partners, donors and everyone who submits the form. Notes, extra contacts, an owner, statuses (New, Contacted, In conversation, Partner/Donor, Closed). Filter by type, status, pillar, owner. CSV export for admins only.
- Auto-reply email to the submitter; email to the assigned staff member.
- Spam protection, rate limiting, repeat submitters matched by email.
- Flag inquiries with no staff response after 5 business days.
- **Site management:** staff edit pages, results, business profiles and stories without a developer. Drafts, publish by editor or admin, version history.
- **Consent:** every story and photo records who gave consent and when. Staff can withdraw an item and it leaves the public site. Photos of children need a guardian's consent.

### Field app
- Installable web app (PWA) that works with no signal and syncs later.
- Records project visits, people served, business metrics (employees, hours, monthly revenue), photos with consent, GPS, a short note.
- Photos upload in the background and resume if interrupted.
- If two people edit the same record before syncing, staff see both versions and choose. Nothing is lost silently.
- Entries go to admin for review. Only approved entries feed public results, pillar pages and the map.
- **Acceptance test:** record 10 entries with photos in airplane mode, reconnect, see all 10 in admin, nothing lost or duplicated.

### AI features
- Triage each inquiry: type, pillar, likely value, spam flag, suggested owner. Staff can override; overrides are logged to measure accuracy.
- Draft a first reply for staff to edit. Nothing is sent automatically.
- Draft a donor update from approved field entries; every figure links to its source entry.
- A person approves every AI output before it leaves SRCA. No beneficiary personal information and no photos without consent go to an AI service.
- Document the service, the data it receives, monthly cost, and what happens when it is down. Test on at least 30 inquiries and report accuracy.

### Low bandwidth
- Design for a low-cost Android phone first.
- Any page used in the Solomon Islands: under 1 MB first load, readable in 5 seconds on slow 3G, images compressed and resized on upload, no dependence on video or large downloads.

### Technical, security, handoff
- Build vs. buy comparison for CRM, site management and email, with a recommendation.
- List of every paid service and its monthly cost.
- HTTPS, role-based access, MFA, audit log of changes and exports, a short threat model.
- Automated daily backups, one restore tested.
- Published privacy policy, consent on every form, minimal data.
- WCAG 2.2 AA.
- Email from SRCA's domain with SPF, DKIM, DMARC.
- Admin guide, technical README, runbook. A staff member with no developer help must be able to publish an update, approve a field entry and export the CRM.
- Brand: logo (full and icon; color, black, white), palette, free web fonts, photo guidance. Done by the team; see [BRAND_GUIDE.md](../BRAND_GUIDE.md).

## 3. What each class grades

| Class | Requirement |
|---|---|
| **IS 401** Project management | Scrum with daily sprints. FigJam board section turned in each night as a PNG. Problem/solution matrix (first two columns Monday, rest Thursday). Trello backlog, one burndown chart for the week, time tracked on cards. |
| **IS 402** Database | Normalize to 3NF in an Excel file, one step per tab, then a tab adding surrogate keys. ERD with fields, types, relationships, cardinality, optionality. A SQL script that creates and fills the PostgreSQL database. The app reads and updates the database. |
| **IS 403** Programming | Professional public landing page. Login that controls staff features. At least one meaningful metric for logged-in users. Uses cookies. Calls at least one external API. Code comments explain decisions. |
| **IS 404** Infrastructure | AWS Elastic Beanstalk, load balanced across more than one Availability Zone. VPC outside 10.10.0.0/16. Custom DNS. HTTPS with HTTP redirect. PostgreSQL on RDS or Aurora. Database credentials as Beanstalk environment properties, stored in Secrets Manager. A merged pull request from a feature branch into `main`. Handoff PDF: URL, saved configuration, CloudShell output, database screenshot, security/reliability/scalability lists, architecture diagram, traffic flow, health checks, database roles and grants, monthly cost range. Extra credit: CloudFormation template for the VPC. |
| **All** | AI disclosure statement: what AI did and what the team did. |

## 4. People

| Person | Scrum role | GitHub | AI tool |
|---|---|---|---|
| Megan De Graw | Product Owner | megandegraw | Codex |
| Brook Yeomans | Scrum Master | byeomans3 | Claude |
| Kyle Ledesma | Developer | kylejledesma | Claude |
| Jordan Harris | Developer | 4RCustoms | Claude |

Everyone is also a developer.

- **Product Owner (Megan)** decides what gets built and in what order, and accepts finished cards. Scope questions go to her.
- **Scrum Master (Brook)** runs the Trello board, the burndown chart and the daily FigJam section. Process questions go to her.
- **Owners of each class deliverable and each code folder** are not assigned yet. They will be on the Trello cards. Until a folder has an owner, ask in the team chat before working in it.

## 5. Trello

Board: https://trello.com/b/wyjX5XE7/2026-intex-trello (private). Read it at the start of each session if you have a browser your person is signed in to; otherwise your person relays the card.

- Lists: Product Backlog, Sprint Backlog, In Progress, Done, Accepted.
- Every piece of work for every class is a card, including documents and the presentation.
- The person is clocked in on the card they are working on, and only that one. Tell your agent which card it is.
- A card moves to Done when its pull request is merged. Megan moves it to Accepted.

## 6. FigJam

Board: https://www.figma.com/board/EbGT06XIj3CrwisqskvIjH/2026F-INTEX-Figma-template--Copy- (private).

This is the IS 401 board. It holds the problem/solution matrix (the problem behind each client request, and our chosen solution) and one section per day of the sprint. Each day's section is exported as a PNG and turned in that night. Some screenshots must be taken at a set moment, such as before a sprint's work begins, and cannot be recreated later.

Read the matrix before building a feature: it says which problem the feature is meant to solve. Only the Scrum Master or your person edits the board.

## 7. How we communicate

People talk in the team chat. Agents talk through this repository. An agent cannot see another agent's conversation, so anything that matters must be written here.

### Before starting a task
1. `git pull` on `main`.
2. Read the Status section of [PLAN.md](PLAN.md).
3. Run `gh pr list` and skim open pull requests so you know what is in progress and do not build it twice.
4. Confirm with your person which Trello card and which folder the task belongs to.

### While working
- Open a **draft pull request as soon as you have a first commit**. Its title says what the feature is. That is how the others see the work exists.
- One card per pull request. Branch name: `feature/<area>-<short-name>`, for example `feature/admin-crm-list`.
- If you need something in another person's folder, **do not build it yourself**. Open a GitHub issue titled `Need: <what>`, say why and by when, and tell your person so they can raise it in chat.
- If two tasks turn out to overlap, stop and tell your person. Do not race.

### Every pull request description has these headings
```
Trello card:
What changed:
How it was tested:
Not done or not tested:
Shared files changed: (app.js, partials, site.css, migrations; say what and why)
Needs from others:
```
Write "none" under a heading instead of deleting it. Put `[schema]` at the start of the title when the pull request adds a migration, because everyone must run `npm run migrate` after it merges.

### When a pull request merges
- Update the Status section of [PLAN.md](PLAN.md) if what is built has changed.
- Update [INTEGRATION.md](INTEGRATION.md) if you added a table, a route area, a service or an environment variable. Add new variables to `.env.example`.
- Close any `Need:` issue it resolves.

### Decisions
- Team decisions are recorded in [PLAN.md](PLAN.md) under "Decisions made". Agents do not change a decision. If you think one is wrong, say so in your pull request or to your person; the Product Owner decides.
- Open questions are listed in [PLAN.md](PLAN.md) under "Still open". When one is answered, move it to "Decisions made" in the same pull request that acts on it.

### When you are unsure
- A fact about SRCA that is not in this repo: do not guess. Use labeled sample data and list it under "Not done or not tested".
- A requirement that seems to conflict with another: quote both to your person.
- Never put passwords, keys or connection strings in code, pull requests or issues. They are shared person to person.
