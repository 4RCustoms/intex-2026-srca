# Solomon Rise & Care website

This is the website for Solomon Rise & Care Association (SR&C), a charity in the Solomon Islands that works on education, basic needs such as clean water and shelter, and jobs.

It is live at **https://solomonrise.org**.

Four BYU students built it for the INTEX project, Fall 2026. You will see "SRCA" in file and folder names. That is the same organization; the site itself says "SR&C".

**Looking after the site from here?** Go to [docs/handoff](docs/handoff/README.md). It has the admin guide, the field app guide, a runbook for routine jobs, a technical README and the sign-off sheet. Every other document is listed in [docs/README.md](docs/README.md).

## What it does

The website is one program with three parts. Each part is for a different group of people.

| Part | Who it is for | Where | What they do there |
|---|---|---|---|
| **Public site** | Donors, partners, anyone | `solomonrise.org` | Read about the work, see results on a map, send a message |
| **Admin** | SR&C office staff | `solomonrise.org/login` | Answer messages, check field reports, edit the website |
| **Field app** | Staff out in the villages | `solomonrise.org/field/` | Record what happened at a project, even with no signal |

All three share one database, so what a field worker records can end up, after a check, as a number on the public site.

## How information moves

There are two main paths. Most of the code exists to serve one of them.

**1. From a village to the public site**

```
Field worker records a visit on their phone   (works offline)
        ↓
The phone sends it when it has signal again
        ↓
It waits in the Review Queue in admin
        ↓
An office staff member approves it
        ↓
The public numbers and the impact map now include it
```

Nobody types a result into a web page. Every number a visitor sees is added up from approved reports. That is the main promise of the site: a donor can trust the numbers because each one traces back to a report that a person checked.

**2. From a visitor to a staff member**

```
Visitor fills in the form on Get involved or Contact
        ↓
It is saved as an inquiry, and the visitor gets an email saying it arrived
        ↓
Staff see it under Inquiries in admin
        ↓
A staff member takes it, sets its status, and writes a reply
```

SR&C has no donate button on purpose. Giving starts with a conversation, so the form is the front door.

## How to use each part

### The public site

Open https://solomonrise.org. No account is needed. The pages are:

- **Home, About, Our work**: who SR&C is and its three areas of work
- **Our businesses**: the small businesses SR&C runs to create jobs, and how close each is to paying its own costs
- **Impact map**: where the work happens
- **Accountability**: money in, and what it paid for, by year and area
- **University projects**: problems that student teams can apply to work on
- **Get involved, Contact**: the form that starts a conversation
- **Blog and stories**: updates written by staff

The chat box on the home page answers questions about SR&C using only what is already public on the site.

### Admin (office staff)

1. Go to `solomonrise.org/login`.
2. Enter your email and password.
3. Enter the six-digit code from the authenticator app on your phone. Every office account needs this second step.

After signing in you see **Today**, a summary of what needs attention. The menu on the left is grouped by job:

| Group | What is in it |
|---|---|
| **Impact** | Results by area of work, and reports you can print or download for donors |
| **People** | Inquiries (messages from visitors), Contacts, and a record of every email the site sent |
| **Field Work** | Review Queue (approve or reject field reports), Consent (permission for photos and stories), All entries |
| **Programs** | Projects, Businesses, and the University board (applications, scoring, milestones) |
| **Website** | Pages, Blog posts, Media (photos), Menus, Giving |
| **Admin** | Accounts, My account, Security (who signed in, what changed), Data Tables |

What you can do depends on your role:

| Role | What it can do |
|---|---|
| **Admin** | Everything, including creating accounts and approving field reports |
| **Editor** | Edit the website (pages, blog posts, photos, menus) and score university applications. Can look at everything else. |
| **Viewer** | Look at every page. Cannot change anything except their own password. |
| **Field employee** | Uses the field app only. Cannot open admin. |

An admin creates accounts under **Admin › Accounts**.

Every screen is explained in the [admin guide](docs/handoff/ADMIN_GUIDE.md).

Common jobs:

- **Answer a message:** People › Inquiries › open one › choose an owner and a status › write the reply › **Send reply**. When AI drafts are switched on, a first draft is already in the reply box for you to edit, and **Draft again with AI** writes a new one.
- **Check a field report:** Field Work › Review Queue › read the report › **Approve** or **Reject**. Only approved reports count in the public numbers.
- **Change a page:** Website › Pages › open the page › edit › **Save draft** › **Publish**. Older versions are kept, so a mistake can be undone.
- **Give numbers to a donor:** Impact › Reports › pick the dates › **Print or save as PDF**. Admins can also download the figures as a spreadsheet file.

### The field app (staff in the villages)

1. On the phone, open `solomonrise.org/field/` while you have signal, and sign in with email and password. You stay signed in on that phone.
2. Add it to the home screen when the phone offers to. On Android there is also an installable app file.
3. From then on it opens with or without signal.

The three tabs at the bottom:

- **Home**: start a record. **Visit a project** says how a project is doing, with photos. **Serve people** records who was helped. **Business** records a business's monthly numbers and costs, and shows only when the project list has a business.
- **To send**: reports saved on the phone that are waiting for signal. They send on their own. There is no button to press.
- **My entries**: what you have already sent, and whether the office approved it.

The words **Online** or **Offline** at the top tell you which state the phone is in.

The [field app guide](docs/handoff/FIELD_APP_GUIDE.md) covers each form, and what to do when a report will not send.

## Why it is built this way

- **It has to work on a cheap phone with almost no data.** Outside the capital, signal is rare. So the field app saves everything on the phone first, and pages are kept small (under 1 MB) with no heavy add-ons.
- **A report is never lost or counted twice.** Each report gets its own ID on the phone the moment it is created. If the phone sends it twice because the signal dropped, the server sees the same ID and keeps only one.
- **A person checks everything before it is public.** Field reports wait for approval. Photos of people are held back until consent is recorded. If someone withdraws consent, the photo comes down.
- **Nothing written by AI is sent on its own.** AI can draft a reply to a message. A staff member reads it, changes it, and presses Send. No personal details of people SR&C helps are given to the AI.
- **One program, not three.** The public site, admin and field app are a single app with a single database. There is one thing to host, one thing to back up, and one place where a number comes from.
- **Plain tools.** The site uses Node, Express, EJS, Knex and PostgreSQL, which are what the BYU classes teach. There is no React and no build step, so each of us can explain every part of it, and so can whoever looks after it next.
- **A record of who did what.** Sign-ins, changes and exports are written to a log that admins can read under Security.

## How the code is organized

When someone opens a page, this happens:

1. **`app.js`** receives the request. It is the front desk: it adds security settings, checks who is signed in, and passes the request on.
2. A file in **`routes/`** matches the address. For example `/about` is handled in `routes/public/index.js`.
3. That file asks the **database** for what the page needs.
4. It fills in a template from **`views/`** (for example `views/public/about.ejs`) with that information.
5. The finished page is sent back to the browser.

Every page in the site follows those five steps.

| Folder | What is inside |
|---|---|
| `app.js` | The starting point. Sets everything up and connects the routes. |
| `routes/public`, `views/public` | The public site: which address shows which page, and the pages themselves |
| `routes/admin`, `views/admin` | The admin area |
| `routes/field`, `views/field`, `public/field` | The field app |
| `views/partials` | Pieces shared by many pages, such as the header and footer |
| `public/` | Files sent to the browser as they are: styles (`css`), scripts (`js`), images (`img`) |
| `services/` | The work behind the pages: adding up results, sending email, checking passwords, talking to the AI service. Routes call these so the same rule lives in one place. |
| `db/migrations` | The history of the database, one file per change. Running them in order builds every table. |
| `db/seeds` | Sample data for trying the site on your own computer |
| `tools/` | Small programs you run by hand, such as creating the first staff account |
| `infra/`, `.ebextensions`, `.platform` | Settings for the Amazon (AWS) servers the live site runs on |
| `docs/` | Guides and longer explanations. [docs/README.md](docs/README.md) lists them all. `docs/handoff` is the set written for SR&C. |

If you want to change something, start here:

| To change | Look in |
|---|---|
| The words or layout of a built-in public page | `views/public/` |
| Colors, fonts, spacing | `public/css/site.css` and [BRAND_GUIDE.md](BRAND_GUIDE.md) |
| The admin menu, or who may open what | `services/adminNav.js` |
| How the public numbers are added up | `services/results.js` |
| What the emails say | `services/email.js` |
| A table in the database | add a new file in `db/migrations` (never edit an old one) |

## Run it on your own computer

You need [Node.js](https://nodejs.org) version 20 or newer and [PostgreSQL](https://www.postgresql.org/download/). Then, in a terminal, inside this folder:

Install the packages the site uses:

```bash
npm install
```

Make your own settings file:

```bash
cp .env.example .env
```

Open `.env` in a text editor. The notes inside explain each line. For a first run you only need to fill in `MFA_ENCRYPTION_KEY`; the note above it gives the command that makes one. Never share this file or add it to GitHub.

Create an empty database:

```bash
createdb srca_dev
```

Build the tables and add sample data:

```bash
npm run migrate && npm run seed
```

Create a staff account for yourself. It asks for an email, a name, a role and a password, then shows a code to add to your authenticator app:

```bash
node tools/create-staff-user.js
```

Start the site:

```bash
npm run dev
```

Open http://localhost:3000 for the public site, http://localhost:3000/login for admin and http://localhost:3000/field/ for the field app.

If you also fill in `SESSION_SECRET` in `.env`, you stay signed in when the site restarts.

`npm run seed` wipes the sample tables and fills them again. Only run it on your own computer, never on the live database.

## How a change reaches the live site

1. Make a branch from `main` and do the work there.
2. Open a pull request on GitHub. A teammate reads it.
3. Merge it into `main`.
4. Deploy `main` to AWS. Any new database changes in `db/migrations` run by themselves right after the deploy.

Nobody changes `main` directly, and one change goes out at a time. If a deploy goes wrong, the previous version is put back and the database is left as it is.

The live site runs on Amazon Web Services: the app on Elastic Beanstalk, the database on RDS, photos and video in S3, email through SES. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) follows a request through all of it. The exact steps to deploy, roll back and restore a backup are in the [runbook](docs/handoff/RUNBOOK.md).

## What is real and what is sample

The facts about the organization (mission, founders, address, phone numbers) came from SR&C. The projects, businesses and figures are sample data until SR&C staff enter their own. The footer says the site is a student prototype.

## Where to read more

| If you want to know | Read |
|---|---|
| How office staff use each admin screen | [Admin guide](docs/handoff/ADMIN_GUIDE.md) |
| How field staff use the phone app | [Field app guide](docs/handoff/FIELD_APP_GUIDE.md) |
| How to do a routine job: reset a password, deploy, restore a backup | [Runbook](docs/handoff/RUNBOOK.md) |
| Hosting, settings, the accounts SR&C must own, and what is not finished | [Technical README](docs/handoff/TECHNICAL_README.md) |
| How the code and the AWS servers connect | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Every table and feature, and where a new one plugs in | [docs/INTEGRATION.md](docs/INTEGRATION.md) |
| The database tables as a diagram | [docs/ERD.md](docs/ERD.md) |
| How the field app works offline | [docs/FIELD_APP.md](docs/FIELD_APP.md) |
| How the page editor works | [docs/CMS_SPEC.md](docs/CMS_SPEC.md) |
| How online giving works | [docs/DONATIONS.md](docs/DONATIONS.md) |
| What could go wrong with security, and what we did about it | [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) |
| What to do if something looks wrong on the live site | [docs/INCIDENT_RESPONSE.md](docs/INCIDENT_RESPONSE.md) |
| Colors, fonts and tone of voice | [BRAND_GUIDE.md](BRAND_GUIDE.md) |
| The team's decisions, build order and open questions | [docs/PLAN.md](docs/PLAN.md) |
| The assignment and team rules | [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md) |
| Everything else, including old planning notes | [docs/README.md](docs/README.md) |

## The team

| Person | Role |
|---|---|
| Megan De Graw | Product Owner |
| Brook Yeomans | Scrum Master |
| Kyle Ledesma | Developer |
| Jordan Harris | Developer |

Tasks are tracked in [Trello](https://trello.com/b/wyjX5XE7/2026-intex-trello).

## AI disclosure

We used AI tools (Claude Code, Codex) for planning, code and documentation. The team reviewed and tested the work and is responsible for all of it. The full statement, with what each person did and what the tools did, is in [docs/AI_DISCLOSURE.md](docs/AI_DISCLOSURE.md). Rules for AI tools working in this repository are in [AGENTS.md](AGENTS.md).
