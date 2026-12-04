# Team plan

What the team decided, the order we built in, the rules the build must meet and what is still open. This used to be in the README; it moved here on 3 Dec 2026 so the README could be a plain introduction for a first-time reader.

**Due:** Thu Dec 3, 11:59 PM. **Presentation:** Fri Dec 4. **Domain:** solomonrise.org

## Status

As of 3 Dec 2026 the site is live at https://solomonrise.org. Groups 1 and 2 of the build order below are built, except AI inquiry triage and its accuracy test. From group 3, the University project board and the field app's "Two versions" screen are built.

Not built: AI inquiry triage and the 30-inquiry accuracy test, AI donor update, receipts with QuickBooks, and the extras list.

What each piece is and where it lives is in [INTEGRATION.md](INTEGRATION.md). Update this section when that changes.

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

One owner per folder (owners are assigned in Trello). Do not edit another owner's folder without asking them. The folder table is in the [README](../README.md#how-the-code-is-organized).

## Still open

Last gone through before the site went live. Some of these are answered now (for example the AWS account and region); strike them as you confirm them.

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

Follow [INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md): one page on what counts as an incident, the first 15 minutes, what not to do and who to tell.

## Security checks

- **npm audit** runs on every pull request (GitHub › Actions › "Security checks"). A red X means a package the live site uses has a known high or critical advisory: update it before merging. Run it yourself with `npm audit --omit=dev`.
- **Dependabot** (`.github/dependabot.yml`) opens a pull request each week when a package or GitHub Action has a newer version. Review and test those like any other PR.
- **Dependabot alerts** must be switched on once by the repo owner: Settings › Code security › Dependabot alerts. Secret scanning is not available for private repositories on GitHub's free plan, so never commit `.env` or keys.

