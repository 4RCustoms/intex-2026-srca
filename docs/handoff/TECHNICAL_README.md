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
