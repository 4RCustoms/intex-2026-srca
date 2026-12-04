# Technical README

For the developer who looks after the SR&C website after the student team. It says what the system is, how to run it, where it is hosted, and what is not finished. Step-by-step jobs are in the [runbook](RUNBOOK.md).

"SRCA" in file names, table names and AWS resource names is the same organization as "SR&C" on the site.

## 1. What it is

One Node.js program serves three things from one PostgreSQL database:

| Part | Address | Users |
|---|---|---|
| Public site | `https://solomonrise.org` | Donors, partners, anyone |
| Admin | `https://solomonrise.org/login`, then `/admin` | Office staff: admin, editor, viewer |
| Field app | `https://solomonrise.org/field/` | Field employees, on phones, with or without signal |

There is no separate front end, no build step and no framework beyond Express. Pages are drawn on the server from EJS templates.

| Layer | What we use |
|---|---|
| Language and server | Node.js 20 or newer (production runs Node 22), Express 5 |
| Pages | EJS templates in `views/`, plain CSS and JavaScript in `public/` |
| Database | PostgreSQL 17, reached through Knex. 42 tables, 40 migrations |
| Sessions | Stored in PostgreSQL (`staff_sessions`, `field_sessions`), so any server can answer any request |
| Uploads | Resized with `sharp`, stored in S3 in production and on disk locally |
| Packages | 16 direct dependencies, listed in `package.json` |

## 2. Run it on your computer

You need Node.js 20 or newer and PostgreSQL.

```bash
npm install
```

```bash
cp .env.example .env
```

Open `.env` and fill in `MFA_ENCRYPTION_KEY`: staff sign-in does not work without it. Fill in `SESSION_SECRET` too, or you are signed out each time the server restarts. The file shows the command that makes each one.

```bash
createdb srca_dev
```

```bash
npm run migrate
```

```bash
npm run seed
```

```bash
npm run dev
```

Open `http://localhost:3000`.

To sign in to admin you need a staff account. Make one in a terminal:

```bash
node tools/create-staff-user.js
```

It asks for an email, a name, a role and a password, then prints a setup address for an authenticator app and eight recovery codes. They are shown once.

**`npm run seed` empties the tables before it fills them with sample data. Run it only on a database on your own computer. Never run it against production.**

## 3. Where things are in the code

A request goes: `app.js` → a file in `routes/` → the database through `db/knex.js` → a template in `views/` → back to the browser.

| Folder or file | What is inside |
|---|---|
| `app.js` | Start-up, security headers, sessions, and the order the routes are tried in |
| `routes/public`, `views/public` | The public site |
| `routes/admin`, `views/admin` | The admin area. `services/adminNav.js` is the one list of admin areas and who may open or change each |
| `routes/field`, `views/field`, `public/field` | The field app, its offline storage (`store.js`) and the Android file (`app.apk`) |
| `services/` | Rules shared by routes: results, email, sign-in, AI, consent, retention |
| `db/migrations` | The schema, one file per change. `db/srca.sql` and `docs/ERD.md` are generated from it |
| `db/seeds` | Sample data for local use |
| `tools/` | Command-line helpers: staff accounts, checks, exports |
| `infra/` | `vpc.yaml`, the network as a CloudFormation template, and its README |
| `.ebextensions`, `.platform` | What Elastic Beanstalk runs on each deploy |
| `docs/` | Design and reference documents (see section 9) |

Three rules the code depends on:

1. **Public numbers are calculated, never typed.** They come from approved field entries in `services/results.js`. Do not add them up anywhere else.
2. **Every admin action checks the role on the server.** Use `staffAuth.requireRole()` on each route. An admin address that is not listed in `services/adminNav.js` is open to admins only.
3. **Never edit a migration that has been merged.** Add a new file. Migrations run by themselves on every deploy.

## 4. Where it is hosted

Everything is in one AWS account, region `us-east-2` (Ohio).

```
Visitor → Route 53 (solomonrise.org) → Application Load Balancer (HTTPS, two zones)
        → Elastic Beanstalk environment "srca-prod" (one t3.micro server, nginx → Node)
        → RDS PostgreSQL "srca-db" (private subnets, reachable from the app servers only)
```

| Piece | Name | Notes |
|---|---|---|
| App | Elastic Beanstalk application `srca`, environment `srca-prod` | Node.js 22 on Amazon Linux 2023, load balanced, 1 server, can grow to 2 |
| Database | RDS `srca-db` | PostgreSQL 17, db.t4g.micro, 20 GB, encrypted, daily backups kept 7 days, deletion protection on, one zone |
| Network | CloudFormation stack `srca-network` | VPC `10.20.0.0/16`, two public and two private subnets. No NAT gateway, to save about $33 a month |
| Files | S3 bucket `srca-media-<account id>` | `public/` holds the home page film, `uploads/` holds photos staff upload |
| Email | Amazon SES | On, but still in the sandbox (see section 8) |
| Secrets | Secrets Manager `srca/database/app`, `srca/app/secrets` | Values are copied onto the Beanstalk environment as properties. The code only reads environment variables |
| Server permissions | IAM role `cougarcalc-eb-ec2-role` | The name comes from an older project in the same account. **Do not delete it as a leftover**: the site uses it for S3, SES and Systems Manager |
| Server access | AWS Systems Manager | No SSH key. See the [runbook](RUNBOOK.md#run-a-command-on-the-server). Nobody has a direct SQL connection to the live database: only the app server can reach it |
| DNS | Route 53 hosted zone for `solomonrise.org` | The domain is registered at Network Solutions, which also hosts the `info@` mailbox |
| HTTPS | ACM certificate on the load balancer | Renews by itself |

More detail: [docs/ARCHITECTURE.md](../ARCHITECTURE.md) follows one request through every piece and lists the code that uses each service. [infra/README.md](../../infra/README.md) covers the network.

## 5. Settings

The app reads settings from environment variables: `.env` on your computer, environment properties on Beanstalk. The full table, with what happens when each is missing, is in [docs/INTEGRATION.md](../INTEGRATION.md#production-settings).

The ones that stop the site when they are wrong:

| Setting | Why it matters |
|---|---|
| `SESSION_SECRET` | The app refuses to start in production without 32 or more characters. Changing it signs every staff member out |
| `MFA_ENCRYPTION_KEY` | Encrypts each staff member's authenticator secret. **If it changes or is lost, no office account can sign in** and each one must be reset. Keep a copy in Secrets Manager |
| `RDS_HOSTNAME`, `RDS_PORT`, `RDS_DB_NAME`, `RDS_USERNAME`, `RDS_PASSWORD` | The database connection |
| `NODE_ENV=production`, `SITE_URL`, `CANONICAL_HOST` | Secure cookies, correct links, one web address |

Optional settings switch features on: `EMAIL_PROVIDER`, `EMAIL_FROM`, `STAFF_NOTIFY_EMAIL` (email), `GEMINI_API_KEY` (chat guide and reply drafts), `MEDIA_BUCKET` (uploads to S3), `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (online giving), `CANARY_CONTACT_EMAIL` and `CANARY_WEBHOOK_SECRET` (traps), `GOOGLE_MAPS_API_KEY` (Google map on the impact page).

Before each deploy, compare what the code reads with what the environment has. A missing `SESSION_SECRET` caused a four-minute outage on 1 December 2026. The two commands are in the [runbook](RUNBOOK.md#deploy-a-new-version).

## 6. Accounts SR&C needs to own

The student team set these up. Each one has to move to a person or mailbox at SR&C before the team steps away.

| Account | What it runs | Monthly cost | What has to happen |
|---|---|---|---|
| AWS | Site, database, files, email | about $52 | The account belongs to a team member today, not to SR&C, and its bills so far were covered by promotional credits. See "Moving to an SR&C AWS account" below |
| Network Solutions | The `solomonrise.org` domain and the `info@` mailbox | $29.99 a year, plus the mailbox plan | Confirm SR&C is the registrant and holds the sign-in |
| GitHub | This repository | $0 | Transfer the repository to an SR&C organization |
| Google AI Studio | The Gemini key for the chat guide and reply drafts | $0 on the free tier | SR&C makes its own key and replaces the team's |
| Google Maps Platform | The map on the impact page (`GOOGLE_MAPS_API_KEY`) | $0 within Google's free monthly allowance; see section 11 | SR&C makes its own Google Cloud project and key, restricted to `solomonrise.org`, and replaces the team's |
| Google Search Console, Bing Webmaster Tools | Search listings | $0 | Add an SR&C owner, then remove the students |
| Canarytokens | The trap AWS key that reports to the Security page | $0 | Re-create it under an SR&C email |
| Android signing key | Signs the field app file. Every later version must use the same key | $0 | Hand the key file and its password to SR&C in person. It is not in this repository |
| Stripe (optional) | Online giving | 2.9% + $0.30 a gift | SR&C opens the account. See [docs/DONATIONS.md](../DONATIONS.md) |
| Google Play (optional) | A store listing for the field app | $25 once | Only if SR&C wants the app in the store |

Passwords and keys are never in this repository, in pull requests or in chat. Hand them over in person or through a password manager.

### Moving to an SR&C AWS account

What has to be re-created or copied in the new account:

1. The network, from `infra/vpc.yaml`.
2. The database: share or copy a snapshot of `srca-db` to the new account and restore it.
3. The media bucket. Its name contains the account number, so it gets a new name, and `MEDIA_BUCKET` changes with it. Copy the files across.
4. The two secrets, `srca/database/app` and `srca/app/secrets`.
5. The Route 53 hosted zone for `solomonrise.org`, then update the name servers at Network Solutions.
6. A new HTTPS certificate in ACM. Certificates cannot be moved between accounts.
7. SES: verify the domain again, add its DKIM records, and ask AWS again for public sending.
8. An instance role with the permissions the site uses (S3 uploads, SES sending, Systems Manager), under a name without "cougarcalc". The current role can also read the database secret, but the code never does, so the new role does not need that.
9. The Elastic Beanstalk application and environment, with every environment property, then deploy the last version.

## 7. Checks

There is no automated test suite. What exists:

| Check | How to run it | What it covers |
|---|---|---|
| Field app | `BASE_URL=http://localhost:3000 node tools/field-v2-check.js` | Sign-in, every record type sent twice, no duplicates, corrections |
| Read-only viewer | `BASE_URL=http://localhost:3000 node tools/viewer-check.js` | A viewer opens every page and can change nothing |
| University board | `BASE_URL=http://localhost:3000 node tools/university-check.js` | Apply, score, approve, milestones, funding release |
| Package advisories | `npm audit --omit=dev` | Runs on every pull request (`.github/workflows/security.yml`) |
| Package updates | Dependabot, weekly | Opens a pull request when a package has a new version |

The three `tools/*-check.js` scripts add test records and refuse to run unless the database and the server are on your own computer.

## 8. What is not finished

Read this before promising anything to SR&C.

| Item | State on 3 December 2026 | What it takes |
|---|---|---|
| Email to the public | SES is in the sandbox. It delivers only to `@solomonrise.org` and to addresses verified one by one. AWS refused the first request for production access | Ask AWS again with more detail, or use another sender. Steps are in the runbook |
| Online giving | Built and switched off. No Stripe key on the server | SR&C decides who receives the money, then follows [docs/DONATIONS.md](../DONATIONS.md) |
| Sample data | Projects, businesses and figures on the live site are sample data, labelled as sample | Remove them and enter SR&C's real projects before the site is promoted |
| Database failover | One zone only | Multi-AZ adds about $14 a month |
| Second app server | One server runs. A deploy restarts it, so the site can blink for a few seconds | Raise the minimum to 2 for about $11 a month |
| Uploaded photos | A photo's S3 address is public and permanent. Withdrawing consent hides the photo on the site but the file address still works for anyone who saved it | Serve uploads through the app, or delete the file on withdrawal |
| Restore test | One restore from the automated daily backup was run on 3 December 2026 and reached a healthy database in about ten minutes. No query was run inside the copy | Repeat it once with a row count |
| Field app on real phones | Checked by script and in a desktop browser, and tested by Jordan on one real phone in airplane mode and on slow 3G. No written record of that test exists, and it was one phone | Run the 10-report airplane-mode test in [docs/FIELD_APP.md](../FIELD_APP.md) on each kind of phone staff will use, and record the result |
| Accessibility | Built to WCAG 2.2 AA. No written audit exists | Run an audit and record it |
| Audit log | Nothing in the app edits or deletes audit rows, but the database does not forbid it | Add a database rule if SR&C needs proof |
| Commands on the server | Session Manager reaches the server, and the line that loads the settings was run there on 3 December 2026. The tools themselves were not run on the server | Try one once while nothing is wrong. See the [runbook](RUNBOOK.md#run-a-command-on-the-server) |

## 9. Other documents

| Document | What it answers |
|---|---|
| [Admin guide](ADMIN_GUIDE.md) | How staff use the admin area |
| [Field app guide](FIELD_APP_GUIDE.md) | How field staff record and send reports on a phone |
| [Runbook](RUNBOOK.md) | How to do each routine job |
| [Sign-off sheet](SIGN_OFF.md) | The three tasks an SR&C staff member completes alone before handoff |
| [docs/ARCHITECTURE.md](../ARCHITECTURE.md) | How a request travels, and which code uses which service |
| [docs/INTEGRATION.md](../INTEGRATION.md) | Where each feature lives in the code, every setting, the email checklist |
| [docs/ERD.md](../ERD.md) | Every table, column and relationship |
| [docs/FIELD_APP.md](../FIELD_APP.md) | How the field app stores and sends reports |
| [docs/THREAT_MODEL.md](../THREAT_MODEL.md) | What could go wrong and what stops it |
| [docs/INCIDENT_RESPONSE.md](../INCIDENT_RESPONSE.md) | What staff do when something looks wrong |
| [docs/DONATIONS.md](../DONATIONS.md) | Online giving and why it is off |
| [docs/README.md](../README.md) | Every document in the repository, by reader |
| [infra/README.md](../../infra/README.md) | The network |
| [BRAND_GUIDE.md](../../BRAND_GUIDE.md) | Colours, type, voice and photo rules |

## 10. Build, configure or buy

The brief asked us to compare three ways of getting each of the three big pieces: build it ourselves, configure an existing tool, or buy a finished product. Prices below are typical list prices at the time of writing; check the vendor's page before deciding anything.

### CRM (inquiries, contacts, owners, statuses, notes)

| Option | Example | Cost | Maintenance | Fit for SR&C |
|---|---|---|---|---|
| **Build (chosen)** | The Inquiries and Contacts screens in this app | $0 extra: same server and database | Needs someone who can read Node.js for fixes and package updates (about one or two hours a month, see the runbook) | The form, the CRM, the field reports and the public results share one database, one sign-in with MFA, one set of roles and one audit log. Nothing is copied between systems |
| Configure | HubSpot free CRM; Salesforce Nonprofit Cloud (donated licences for eligible nonprofits) | $0 to start; paid tiers once SR&C needs more users or automation | Vendor runs it; SR&C learns its settings | Strong CRM, but the website form, roles and audit log would live in a second system, and the field data would not be in it |
| Buy | A donor CRM such as Bloomerang or Little Green Light | A monthly subscription, usually priced by number of contacts | Vendor runs it | Built for US fundraising; more than SR&C needs today, and still separate from the field app |

**Recommendation: build, which is what is running.** It costs nothing extra, it does exactly what the brief lists (statuses, owners, notes, extra contacts, filters, CSV export for admins, five-day flag, repeat submitters matched by email), and it keeps donor data and field results in one place SR&C controls. If SR&C ever has no developer at all, HubSpot's free CRM is the fallback: export the CSV and import it.

### Site management (pages, posts, photos, draft and publish)

| Option | Example | Cost | Maintenance | Fit for SR&C |
|---|---|---|---|---|
| **Build (chosen)** | The page editor, Blog posts, Media and Menus screens | $0 extra | Same as above | Public results are calculated from approved field reports in the same database. Drafts, publishing by editors and admins, and version history are built in. One staff sign-in |
| Configure | WordPress on its own hosting | Hosting plus paid plugins for some features | Core, theme and plugin updates every month; WordPress sites are a common target for attacks (the Security page already shows bots trying `/wp-login.php`) | Would need a plugin or custom code to show field results, and a second login and audit trail |
| Buy | Squarespace or Wix | A monthly plan | Vendor runs it | Easy to edit, but cannot read SR&C's field data, so results would be typed in by hand, which the brief rules out |

**Recommendation: build.** The brief's core rule is that results come from recorded data, not typed text. A separate website builder cannot do that without custom work, which removes its advantage.

### Email (automatic replies, staff notices, security alerts)

| Option | Example | Cost | Maintenance | Fit for SR&C |
|---|---|---|---|---|
| Build | Run our own mail server | Server time plus a lot of work | High: deliverability, spam lists, security | Poor. Mail from a home-made server usually lands in spam |
| **Configure (chosen)** | Amazon SES, sending from `solomonrise.org` | $0.10 per 1,000 emails; SR&C's volume rounds to $0 | Low: AWS runs it. SPF, DKIM and DMARC are set in DNS (see the runbook) | Same AWS account as the site, so no extra account or bill. Still in the SES sandbox: see section 8 |
| Buy | A newsletter or transactional service (Mailchimp, SendGrid, Brevo) | Free tiers exist; paid plans by volume | Low | Good for newsletters to many people; more than needed for one reply per inquiry |

**Recommendation: configure Amazon SES** for the site's own emails. If SR&C later sends a newsletter to the people who ticked "Send me SR&C updates", export those contacts and use a newsletter service's free tier rather than building one.

## 11. Running costs

Every paid service, and what it costs each month. AWS figures are on-demand prices for `us-east-2` (Ohio) for the setup in section 4, rounded up. Use the AWS Pricing Calculator or the Billing console for exact numbers.

| Service | What it is | Monthly cost (estimate) |
|---|---|---|
| EC2 | One `t3.micro` app server plus its disk | about $8 |
| Application Load Balancer | HTTPS in front of the server, two zones | about $18 to $22 (hourly charge plus traffic units) |
| RDS PostgreSQL | `db.t4g.micro`, 20 GB, one zone, 7 days of backups | about $14 |
| Public IPv4 addresses | AWS charges about $3.65 a month for each public address (the load balancer uses two, the server one) | about $11 |
| Route 53 | Hosted zone and DNS lookups | about $1 |
| Secrets Manager | Two secrets | about $1 |
| S3 | Photos and the home page film | under $1 |
| SES | Email | under $1 |
| Data out of AWS, CloudWatch logs | Pages and images sent to visitors | $0 to $3 at current traffic |
| **AWS total** | | **about $52 to $62** |
| Domain (Network Solutions) | `solomonrise.org`, $29.99 a year | about $2.50 |
| `info@` mailbox (Network Solutions) | The mailbox plan on the domain | the plan's price; check the Network Solutions account |
| Gemini API | Chat guide and reply drafts | $0 on the free tier (section 12) |
| Google Maps Platform | The impact map | $0 within Google's free monthly allowance for map loads; beyond it Google charges per 1,000 loads. At current traffic this stays free |
| Stripe | Online giving | No monthly fee; a fee on each gift (see section 6) |
| GitHub | The repository | $0 |
| **Total today** | | **about $55 to $65 a month** |

**Optional upgrades** (listed in the runbook under "Add a server or a bigger server"): a second app server (about $11), a bigger server (about $8) and a database in two zones (about $14). With all three the AWS total is about $85 to $95 a month.

**Budget.** SR&C has not given the team a monthly budget in writing. The team planned to stay under $200 a month ([docs/PLAN.md](../PLAN.md)), and today's setup is well under that. SR&C should choose a number and set an alert at that amount in AWS (Billing › Budgets › Create budget, monthly cost budget, email alert), and a budget alert in Google Cloud for the Maps and Gemini keys.

**What the estimate assumes:** traffic of a small nonprofit site (a few thousand visits a month), one app server running all month, no NAT gateway, under 1,000 emails a month, under 5 GB of photos, and prices as published by AWS and Google at the time of writing.

## 12. AI services

| | Chat guide (public site) | Reply drafts (admin, Inquiries) |
|---|---|---|
| Service | Google Gemini API (Google AI Studio key, free tier). Model `gemini-3.8-flash`, with `gemini-flash-latest`, `gemini-flash-lite-latest` and `gemini-3.7-flash` tried in turn if one is busy (`services/gemini.js`) | Same |
| What it receives | The visitor's question and SR&C's public facts. No staff, inquiry or field data | The inquiry's type, areas of interest and message, with email addresses and phone numbers removed first. No beneficiary information, no photos |
| Who approves the output | The visitor reads an answer about public facts only; the site tells them it is AI | A staff member edits every draft and presses Send. Nothing is sent automatically |
| Limits | 300 questions a day for the whole site (`routes/public/index.js`) | Only when a staff member presses the button |
| Monthly cost | $0 on the free tier. Google's free tier may use submitted text to improve its products, which the privacy page tells visitors | $0 on the free tier |
| If Gemini is down or the key is missing | The chat says it is unavailable and points to the site and the contact form. Every other page works | The draft button returns nothing; the staff member writes the reply themselves. The inquiry is saved as normal |

If SR&C moves to Google's paid tier (so submitted text is not used for training), cost depends on the model and on how many questions arrive. At the 300-question daily cap it would be a few dollars a month on a Flash model; set a Google Cloud budget alert before switching.

**Accuracy.** The brief asked for AI inquiry triage and an accuracy test on at least 30 inquiries. Triage was not built (see [docs/AI_DISCLOSURE.md](../AI_DISCLOSURE.md)), so there is no triage accuracy result. Reply drafts have not been scored for accuracy either. One known fault: the instructions in `services/replyDraft.js` describe giving as arranged person to person, so a draft to a donor can say so even when online giving is switched on. Staff must check every draft before sending, which the screen says.

## 13. Logo and brand files

- **What is in this repository:** web versions only, in `public/img/brand/` (WebP logos, PNG app icons and favicon), and the rules for colour, type and photos in [BRAND_GUIDE.md](../../BRAND_GUIDE.md).
- **Where the originals are:** the full brand folder, `Images/SRCA Brand Guide/`, is kept out of git because of its size. Jordan holds it. It is handed to SR&C with the other account details, in person or through a shared drive SR&C owns.
- **What SR&C should check is in that folder:** the full logo and the compact icon, each in colour, one-colour black and one-colour white; SVG, PNG and PDF exports; and the editable source files.
- **Ownership:** the logo and brand were made for SR&C under the project brief, which says SR&C owns all rights to them. SR&C may use, change and print them anywhere without asking the team.
- **Remaking the web files** after a change to the originals: `python3 tools/photos/build.py`, as described in BRAND_GUIDE.md.
