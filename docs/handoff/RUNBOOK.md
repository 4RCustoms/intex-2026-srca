# Runbook

How to do the routine jobs. Part 1 is for SR&C staff and needs no developer. Part 2 is for the developer and needs access to the AWS account.

If something looks wrong and you are not sure what it is, start with [docs/INCIDENT_RESPONSE.md](../INCIDENT_RESPONSE.md).

**Part 1. Staff jobs, in admin**

- [Add a staff member](#add-a-staff-member)
- [Someone forgot their password or lost their phone](#someone-forgot-their-password-or-lost-their-phone)
- [Someone leaves SR&C](#someone-leaves-src)
- [A laptop or phone is lost](#a-laptop-or-phone-is-lost)
- [Set up the field app on a phone](#set-up-the-field-app-on-a-phone)
- [A security email or a strange row on the Security page](#a-security-email-or-a-strange-row-on-the-security-page)
- [Take something off the website now](#take-something-off-the-website-now)
- [Someone withdraws consent](#someone-withdraws-consent)
- [Send results to a donor or the board](#send-results-to-a-donor-or-the-board)
- [A reply email was not delivered](#a-reply-email-was-not-delivered)
- [Quarterly account check](#quarterly-account-check)

**Part 2. Developer jobs, in AWS**

- [Check the site is healthy](#check-the-site-is-healthy)
- [Read the server log](#read-the-server-log)
- [Deploy a new version](#deploy-a-new-version)
- [Roll back](#roll-back)
- [Change a setting](#change-a-setting)
- [Back up and restore the database](#back-up-and-restore-the-database)
- [Run a command on the server](#run-a-command-on-the-server)
- [Switch on email to the public](#switch-on-email-to-the-public)
- [Switch on the AI features, or change the key](#switch-on-the-ai-features-or-change-the-key)
- [Switch on online giving](#switch-on-online-giving)
- [Add a server or a bigger server](#add-a-server-or-a-bigger-server)
- [Update packages](#update-packages)
- [Ship a new field app file](#ship-a-new-field-app-file)
- [Replace the sample data](#replace-the-sample-data)
- [Pause the site to stop the bill](#pause-the-site-to-stop-the-bill)
- [Dates to put in a calendar](#dates-to-put-in-a-calendar)

---

## Part 1. Staff jobs

These need an admin account and nothing else. The [admin guide](ADMIN_GUIDE.md) explains each screen.

### Add a staff member

| Who | Do this |
|---|---|
| Office staff | Admin › Accounts › **Add office staff**: name, email, the lowest role that fits › **Create account and get link**. If email does not reach them, send the link privately. It works once, for 24 hours |
| Field employee | Admin › Accounts › **Add a field employee**: name, email, a password of 12 or more characters typed twice › **Create field account**. Tell them the password in person |

Keep at least two admins, each with their own phone. If the only admin is locked out, only a developer can get SR&C back in.

### Someone forgot their password or lost their phone

1. Check it is really them: in person, or by calling a number you already have.
2. **Office staff:** Admin › Accounts › **Reset link** beside their name. Send them the link. They choose a new password, set up the authenticator again and get new recovery codes. Until then they can still sign in with a recovery code.
3. **Field employee:** Admin › Accounts › **Reset password** › type a new one twice › **Save new password**. Tell them in person. Their phones are signed out.
4. **An admin who has no other admin to help:** a developer runs the reset on the server. See [Run a command on the server](#run-a-command-on-the-server).

### Someone leaves SR&C

1. Admin › Accounts › **Deactivate** beside their name. They are signed out of every browser and phone at once. Their history stays.
2. Give their open inquiries a new owner: People › Inquiries › Owner filter › their name.
3. If they were an admin, check SR&C still has at least two.
4. If they knew a shared password (for example the Network Solutions or AWS sign-in), change it.

### A laptop or phone is lost

1. Admin › Security › **Active sessions**.
2. For a field phone, press **End this phone**. For a laptop, press **Sign [name] out everywhere**. Confirm your password.
3. If the person's password may be known to someone else, send them a reset link (above).
4. Field reports still waiting on a lost phone are lost with it. Ask the field employee what they had not sent.

### Set up the field app on a phone

1. Make the field employee's account (above).
2. On the phone, with signal, open `https://solomonrise.org/field/` and sign in with email and password.
3. Press **Install app** (Android), or Share › Add to Home Screen (iPhone). On Android there is also an app file at `https://solomonrise.org/field/app.apk` (Android 7 or newer).
4. Record one practice visit with **Visit a project** (a visit adds no names to the shared list of people). Check the top of the screen says "Your report is sent." and **To send** says "Nothing is waiting. Everything on this phone has been sent." Then reject the practice report in the Review Queue so it never counts.
5. From then on the app opens with or without signal, and the phone stays signed in. Give the field employee the [field app guide](FIELD_APP_GUIDE.md).

### A security email or a strange row on the Security page

Follow [docs/INCIDENT_RESPONSE.md](../INCIDENT_RESPONSE.md). In short:

| You see | Do |
|---|---|
| A "decoy hit" email, or hits on the Security tab | Usually bots. Nothing, unless the same address keeps coming back or hits jump suddenly |
| A row ending "(canary contact email)" or "(canary AWS key used)" | Serious. Someone has a copy of SR&C's data or code. Tell the developer and SR&C leadership now |
| An account lock email | Someone may be guessing that password. Talk to the person, then send a reset link |
| "Signed in from a new browser" the person does not recognise | End their sessions and send a reset link |

Do not delete records or logs to clean up. They are the evidence.

### Take something off the website now

| What | How |
|---|---|
| A page or blog post | Open it › **⋯** More actions › **Unpublish**. The draft and versions stay |
| A photo or video | Website › Media › turn off the **Shown on the website** switch on its row, or open its details and choose **Consent withdrawn: hide it** |
| A story from the field | Field Work › Review Queue › Approved › **Move back to review**, then **Reject**. Then Field Work › Consent › Stories › **Withdraw**. Withdraw alone leaves it on the Success stories page |
| A field report's numbers | Field Work › Review Queue › Approved › **Move back to review**, then **Reject** |
| A menu link | Website › Menus › untick it › **Save menus** |

Each of these is live at once. If the site itself shows something SR&C did not publish, tell the developer.

### Someone withdraws consent

1. Find the photo (Website › Media) or the story (Field Work › Consent › Stories).
2. Withdraw it. A photo leaves the site at once. **A story does not leave the Success stories page or the Impact map:** also open Field Work › Review Queue › **Approved**, press **Move back to review**, then **Reject**.
3. Add a note of who asked and when, for example on their inquiry if they wrote in.
4. If they asked, tell the developer: a copy of a photo already downloaded by someone else cannot be recalled, and the file's direct web address stays reachable until the file is deleted.

### Send results to a donor or the board

1. Impact › Reports. Choose the year or dates, and a pillar or project. Press **Create summary**.
2. Check it does not say sample figures.
3. Press **Print or save as PDF** and save it with the year and pillar in the name.
4. Admins can download the CSV for a spreadsheet.

### A reply email was not delivered

People › Emails › **Sent and not sent** shows each email and why it failed. Until AWS approves public sending, email only reaches addresses at `solomonrise.org` and addresses verified by the developer.

1. Copy your text from the reply box before you leave the page. A reply that was not sent is not saved anywhere; if you already left, write it again.
2. Send it from your own mailbox to the address on the inquiry.
3. Add a note on the inquiry saying you replied.

### Quarterly account check

1. Admin › Accounts. Deactivate anyone who has left.
2. Check each person has the lowest role they need, and that there are at least two admins.
3. Admin › Security › Sign-in activity. Look for repeated failures or unknown browsers.
4. Admin › Security › Audit log › What: Exports and downloads. Check every export was expected.

---

## Part 2. Developer jobs

Everything is in AWS region `us-east-2`. Build the deploy file on your own computer; run every other command in AWS CloudShell (in the console, a normal `us-east-2` tab, signed in as the account's admin user). `<account id>` is the 12-digit AWS account number.

Do not use a CloudShell VPC environment: AWS CLI calls hang there.

Four rules the team kept, and why:

1. **Take a database snapshot before every deploy.** It is the way back if a migration goes wrong.
2. **Roll back the application version, not the database.** Several migrations drop tables in their `down()` step. Running them backwards deletes data.
3. **Add, never replace.** When you change DNS records, IAM policies or bucket policies, add a statement or a record. Do not overwrite what is there.
4. **Keep old application versions and snapshots** until the new version has run for a few days. Nothing deletes them automatically (see [Dates to put in a calendar](#dates-to-put-in-a-calendar)).

### Check the site is healthy

| Check | Healthy answer |
|---|---|
| `https://solomonrise.org/health` | `ok` |
| `https://solomonrise.org/` | The home page |
| `http://solomonrise.org/` | Redirects to `https://` |
| `https://solomonrise.org/admin` | Redirects to `/login` |
| `https://solomonrise.org/field/` | The field app sign-in |

```bash
aws elasticbeanstalk describe-environments --environment-names srca-prod --query 'Environments[0].[VersionLabel,Status,Health,HealthStatus]' --output text
```

Healthy is the version you expect, then `Ready`, `Green`, `Ok`.

```bash
for p in / /about /contact /login /field/; do printf '%s ' $p; curl -s -o /dev/null -w '%{http_code}\n' https://solomonrise.org$p; done
```

Each line should end in `200`.

### Read the server log

Logs are not streamed to CloudWatch, so ask Beanstalk for them.

In the console: Elastic Beanstalk › Environments › `srca-prod` › Logs › Request logs › Last 100 lines. The app's own lines are under `/var/log/web.stdout.log`.

In CloudShell:

```bash
aws elasticbeanstalk request-environment-info --environment-name srca-prod --info-type tail
```

Wait about 20 seconds, then:

```bash
U=$(aws elasticbeanstalk retrieve-environment-info --environment-name srca-prod --info-type tail --query 'EnvironmentInfo[-1].Message' --output text); curl -s "$U" | awk '/web\.stdout\.log$/{getline; f=1; next} /^---/{f=0} f'
```

The link in `$U` works for a short time and the log can hold email addresses and IP addresses: never paste either anywhere. Use `--info-type bundle` for the full logs.

Lines worth knowing:

| Line | Meaning |
|---|---|
| `SR&C site running on port ...` | The app started |
| `Error: Set SESSION_SECRET to at least 32 characters ...` | The setting is missing. The app will not start until it is set |
| `MFA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.` | The setting is missing or wrong. Staff cannot sign in |
| `[email] not sent: ... (AccessDeniedException)` | The server's IAM role may not call `ses:SendEmail` |
| `[email] not sent: ... (MessageRejected)` | SES refused. In the sandbox this means the recipient is not verified |
| `Batch N run: M migrations` | A deploy brought the database up to date |
| `Retention: deleted ...` | The daily clean-up ran |

### Deploy a new version

Deploys are done by hand, from `main`. The environment deploys all at once to its one server, so every deploy is a short restart: the last few took 30 to 90 seconds, and the site can fail for a few seconds.

1. **Merge to `main`** through a pull request. Do not deploy a branch.
2. **Compare settings.** Look at what changed since the last deploy: new settings read with `process.env`, new migrations, package changes, `.platform` or `.ebextensions` changes, and field app files. List what the code reads and what it refuses to start without, then compare with the environment properties on `srca-prod`. A missing `SESSION_SECRET` caused the outage of 1 December 2026.

   ```bash
   grep -rhoE "process\.env\.[A-Z_][A-Z0-9_]*" --include="*.js" --include="*.ejs" --exclude-dir=node_modules . | sed 's/process\.env\.//' | sort -u
   ```

   ```bash
   grep -rn "throw new Error" --include="*.js" app.js routes services knexfile.js
   ```

3. **Read the new migrations** in `db/migrations`. They run by themselves after the deploy. Check that none drops or renames something the running version still uses.
4. **Build the bundle on your computer** from the commit, not from your working folder. `git archive` packs only committed files, so `.env` can never get in. `<sha>` is the 7-character commit id and `<n>` the next version number.

   ```bash
   git fetch origin && git rev-parse origin/main
   ```

   ```bash
   git archive --format=zip <sha> -o v<n>-<sha>.zip
   ```

   ```bash
   shasum -a 256 v<n>-<sha>.zip
   ```

5. **Upload it to CloudShell** (Actions › Upload file) and check it arrived whole: the hash must match the one on your computer.

   ```bash
   sha256sum ~/v<n>-<sha>.zip
   ```

6. **Snapshot the database** and wait until it is ready. This takes 3 to 5 minutes. Do not deploy before it is `available`.

   ```bash
   aws rds create-db-snapshot --db-instance-identifier srca-db --db-snapshot-identifier srca-db-before-<sha>
   ```

   ```bash
   aws rds wait db-snapshot-available --db-snapshot-identifier srca-db-before-<sha>
   ```

7. **Copy it to S3 and register the version.** `create-application-version` answers `UNPROCESSED`; that is normal.

   ```bash
   B=elasticbeanstalk-us-east-2-<account id>; K=srca/v<n>-<sha>.zip
   ```

   ```bash
   aws s3 cp ~/v<n>-<sha>.zip s3://$B/$K --only-show-errors
   ```

   ```bash
   aws elasticbeanstalk create-application-version --application-name srca --version-label v<n>-<sha> --description 'main <sha>: <pull requests>' --source-bundle S3Bucket=$B,S3Key=$K
   ```

8. **Deploy it.**

   ```bash
   aws elasticbeanstalk update-environment --environment-name srca-prod --version-label v<n>-<sha>
   ```

   To add a setting in the same restart, add `--option-settings file://$HOME/opts.json` (see [Change a setting](#change-a-setting)).

   **Watch it finish.** Repeat the `describe-environments` command from [Check the site is healthy](#check-the-site-is-healthy) until it shows `Ready Green Ok`, then run the address checks there. A warning about the default Node.js version appears on every deploy and can be ignored.

   ```bash
   aws elasticbeanstalk describe-events --environment-name srca-prod --start-time <deploy time, UTC, ISO format> --query 'Events[].[EventDate,Severity,Message]' --output text
   ```

9. **Look for the migration line** in the server log if the release had migrations, and for any error after the deploy time.
10. **Write down** the version, the commit, the snapshot name and the version to roll back to.

What runs on the server during a deploy, all from this repository:

| File | What it does |
|---|---|
| `.platform/hooks/prebuild/00_swap.sh` | Adds 2 GB of swap so `npm install` fits in the server's 1 GB of memory |
| `.ebextensions/01-env.config` | Sets `NODE_ENV`, `SITE_URL`, `CANONICAL_HOST` and the `/health` check |
| `.platform/hooks/postdeploy/01_migrate.sh` | Runs `npm run migrate` |
| `.platform/confighooks/postdeploy/01_migrate.sh` | The same, after a settings change. Keep the commands in the two files the same |
| `.platform/nginx/conf.d/upload_size.conf` | Allows uploads up to 105 MB |

Do not add an nginx gzip file. Beanstalk already sets gzip, and a second setting stopped nginx starting on 1 December 2026. Compression is done in `app.js`.

### Roll back

Point the environment at the previous version. Like a deploy, this takes a minute or two.

```bash
aws elasticbeanstalk update-environment --environment-name srca-prod --version-label <previous version label>
```

List the versions if you do not have the label:

```bash
aws elasticbeanstalk describe-application-versions --application-name srca --query 'ApplicationVersions[].[VersionLabel,DateCreated]' --output table
```

This rolls back the application only. Leave the database alone: the older code runs on the newer schema, because migrations only add, and `down()` is never run because it drops tables. If data itself is damaged, restore from the snapshot taken before the deploy (see below), and expect to lose what was entered since.

### Change a setting

In the console: Elastic Beanstalk › Environments › `srca-prod` › Configuration › Updates, monitoring and logging › Edit › Environment properties. Add or change the property and press Apply. The environment restarts the app and runs the migration hook. It takes a few minutes.

- Put secret values in Secrets Manager first (`srca/app/secrets`), then copy the value onto the environment. The code reads only the environment.
- Use the console for secret values. A value typed into a command stays in the shell history.
- **Never change `MFA_ENCRYPTION_KEY`.** Every office account would have to be reset.
- Changing `SESSION_SECRET` signs every staff member out. Field phones stay signed in.

From CloudShell, write the change to a file in your CloudShell home folder (never in the repository):

```json
[{"Namespace":"aws:elasticbeanstalk:application:environment","OptionName":"NAME","Value":"..."}]
```

then apply it, and delete the file afterwards:

```bash
aws elasticbeanstalk update-environment --environment-name srca-prod --option-settings file://$HOME/opts.json
```

A settings change restarts the app and runs `.platform/confighooks/postdeploy/01_migrate.sh`. Anyone with Beanstalk console access to the environment can read the values.

### Back up and restore the database

**What happens by itself.** RDS takes a backup every day between 04:47 and 05:17 UTC and keeps 7 days. It can also restore to any minute in those 7 days. Deletion protection is on, so the database cannot be deleted by accident.

**Take a snapshot by hand** before a deploy or any risky change. Manual snapshots are kept until someone deletes them.

```bash
aws rds create-db-snapshot --db-instance-identifier srca-db --db-snapshot-identifier srca-db-<reason>-<date>
```

**List what you can restore from.**

```bash
aws rds describe-db-snapshots --db-instance-identifier srca-db --query 'DBSnapshots[].[DBSnapshotIdentifier,SnapshotCreateTime,Status]' --output table
```

**Restore.** A restore always makes a new database next to the live one. It never overwrites `srca-db`.

1. Restore the snapshot to a new instance in the same private subnets and security group. This took about ten minutes when the team tested it on 3 December 2026.

   ```bash
   aws rds restore-db-instance-from-db-snapshot --db-instance-identifier srca-db-restore-<date> --db-snapshot-identifier <snapshot name> --db-instance-class db.t4g.micro --db-subnet-group-name srca-db-subnets --vpc-security-group-ids <database security group id> --no-publicly-accessible --no-multi-az
   ```

   To restore to a minute instead of a snapshot, use `restore-db-instance-to-point-in-time` with `--source-db-instance-identifier srca-db`, `--target-db-instance-identifier srca-db-restore-<date>` and `--restore-time`, plus the same subnet group, security group and class options as above.

2. Wait until it is `available`, and read its address.

   ```bash
   aws rds describe-db-instances --db-instance-identifier srca-db-restore-<date> --query 'DBInstances[0].[DBInstanceStatus,Endpoint.Address]'
   ```

3. Point the app at it: change `RDS_HOSTNAME` on `srca-prod` to the new address (see Change a setting). The user name, password and database name are the same as in the snapshot. The team proved steps 1 and 2 on 3 December 2026 but has never repointed the live app at a restored copy, so plan for it to take longer the first time.
4. Check the site, sign in to admin, and look at Inquiries and the Review Queue.
5. Turn on deletion protection for the new instance, and update the host in the `srca/database/app` secret so the record matches.
6. Keep the old instance, stopped or renamed, until you are sure. Then take a final snapshot and delete it.

The database security group id is in [infra/README.md](../../infra/README.md).

**Test a restore** once or twice a year: do steps 1 and 2, then count the rows in one table of the copy from the app server (the copy uses the same security group, so only the app server can reach it). Open a session as in [Run a command on the server](#run-a-command-on-the-server), go to `/var/app/current`, and run this with the copy's address in place of `<copy address>`:

```bash
node -e 'Object.assign(process.env, JSON.parse(require("fs").readFileSync(3, "utf8")), { RDS_HOSTNAME: process.argv[1] }); const db = require("./db/knex"); db("inquiries").count("* as rows").first().then((r) => { console.log(r); return db.destroy(); })' <copy address> 3< <(/opt/elasticbeanstalk/bin/get-config environment)
```

It only reads. Then delete the copy with `--skip-final-snapshot`. The team's test on 3 December 2026 reached a healthy copy but did not run a query inside it.

### Run a command on the server

Some jobs need a command on the server itself, because the database accepts connections from the app servers only:

- `node tools/reset-staff-access.js`: a staff member lost both their authenticator phone and their recovery codes, or the last admin is locked out.
- `node tools/create-staff-user.js`: make the first admin account on a new database. After that, admins add people in admin, under Accounts.
- `node tools/add-canary-contact.js`: add the trap contact once, after `CANARY_CONTACT_EMAIL` is set.

The server has no SSH key, so SSH and `eb ssh` do not work. It is registered with AWS Systems Manager, which gives a terminal in the browser:

1. In the AWS console, open Systems Manager › Session Manager › Start session.
2. Choose the `srca-prod` instance, and press Start session. A terminal opens in the browser.
3. Become root and go to the app:

   ```bash
   sudo -i
   ```

   ```bash
   cd /var/app/current
   ```

4. Run the tool with the environment's settings loaded. The settings are read straight from Beanstalk and are not written to disk.

   ```bash
   node -e 'Object.assign(process.env, JSON.parse(require("fs").readFileSync(3, "utf8"))); require("./tools/reset-staff-access.js")' 3< <(/opt/elasticbeanstalk/bin/get-config environment)
   ```

   Put the name of the tool you need in place of `reset-staff-access.js`.

5. Answer the questions. Passwords are typed hidden. Give the printed authenticator setup key (a line starting `otpauth://`, which they add to their authenticator app) and recovery codes to the person privately, in person or by phone. They are not shown again.
6. Close the session.

Check who is asking before you reset anyone: in person, or by calling a number you already have for them.

The line in step 4 reads the settings the same way `.platform/hooks/postdeploy/01_migrate.sh` does on every deploy, so values with spaces or symbols, such as `EMAIL_FROM`, arrive intact. The team has run commands on this server through Systems Manager, but not this line in this form. Try it once while nothing is wrong, with the "codes" choice on your own account, so you know it works before you need it. That choice gives you new recovery codes and the old ones stop working, so save the new ones.

Use an interactive session, not Systems Manager Run Command, for these tools. Run Command sends the output back to whoever ran it, and these tools print a setup address and recovery codes that only the person they belong to should see.

**Keep at least two admin accounts**, each with its own authenticator phone. If the only admin loses their phone and their recovery codes, this server command is the only way back in.

### Switch on email to the public

Email is on. It sends from `Solomon Rise & Care <info@solomonrise.org>` through Amazon SES. SES is still in the sandbox, so it delivers only to addresses at `solomonrise.org` and to addresses verified one by one. Anyone else gets nothing, and the reply page tells staff the email was not sent.

AWS refused the first request to leave the sandbox. To ask again:

1. SES › Account dashboard › Request production access. Mail type: Transactional. Website: `https://solomonrise.org`.
2. Say exactly what is sent: an automatic reply to people who use the contact form, staff replies to those people, and account notices to SR&C's own staff. Say the volume is low, that every recipient wrote to SR&C first, and that bounces and complaints go to the account suppression list.
3. Check the domain's records are in place first: DKIM, SPF, DMARC and the mailbox MX records. The checklist is in [docs/INTEGRATION.md](../INTEGRATION.md#turning-email-on-in-aws-checklist).
4. Once AWS approves, nothing changes in the code or the settings.

Until then, to let one more outside address receive email: SES › Identities › Create identity › Email address. That person clicks the link AWS sends them.

To turn email off: remove the `EMAIL_PROVIDER` property. Staff then answer from their own mailbox, and the reply page says so.

### Switch on the AI features, or change the key

One key runs the home page chat guide and "Draft with AI" on inquiries. Both are optional. Without a key the chat says it is not set up and staff write replies by hand.

1. Make a key in Google AI Studio under an SR&C Google account. Keep the project on the free tier: do not link a billing account.
2. Add `GEMINI_API_KEY` to the `srca/app/secrets` secret, then to the environment properties of `srca-prod`.
3. Leave `GEMINI_MODEL` unset. If Google retires the default model, the code falls back to three others in turn; set `GEMINI_MODEL` only to choose a new first choice.
4. Check: on the home page, ask the chat guide "How did SR&C begin?". Then open an inquiry in admin and look for a draft in the reply box.

The chat allows 10 questions per visitor in 15 minutes and 300 a day in total. On the free tier Google may use the questions to improve its products; the privacy page says so.

### Switch on online giving

It is built and ships switched off. Read [docs/DONATIONS.md](../DONATIONS.md) first: SR&C has to decide who receives the money and what a receipt says before any setting changes.

1. SR&C opens a Stripe account.
2. Add `STRIPE_SECRET_KEY` to the environment. Start with a test key.
3. In Stripe, add `https://solomonrise.org/stripe/webhook` as a webhook endpoint, and put its signing secret in `STRIPE_WEBHOOK_SECRET`. Test mode and live mode each need their own webhook and secret.
4. In admin, Website › Giving, an admin chooses Test, and makes a gift with a Stripe test card.
5. Swap in the live key and the live webhook secret, choose Live, tick the three checks, and make one small real gift.

A key alone does not turn the Give page on, and a mode that does not match the key counts as off.

### Add a server or a bigger server

Elastic Beanstalk › `srca-prod` › Configuration › Instances and Capacity.

| Change | Cost | Effect |
|---|---|---|
| Minimum instances 1 → 2 | about $11 a month | A deploy or a failed server no longer interrupts the site |
| `t3.micro` → `t3.small` | about $8 a month | Twice the memory |
| RDS Multi-AZ | about $14 a month | The database survives a zone failure |

Sessions are in the database, so a second server needs no code change.

### Update packages

Dependabot opens a pull request each week when a package has a new version. For each one:

1. Read what changed.
2. Run the site locally and the three checks in `tools/` (see the [technical README](TECHNICAL_README.md#7-checks)).
3. Merge, then deploy.

`npm audit --omit=dev` runs on every pull request and fails on a high or critical advisory. Plan on one or two hours a month.

Elastic Beanstalk also offers platform updates (the Node.js and operating system version) under Configuration › Managed updates. Take a snapshot first and apply them outside working hours.

### Ship a new field app file

Field employees normally need nothing: the field app is a web app, and a deploy updates it the next time a phone opens it with signal.

The Android file at `/field/app.apk` only changes if the app's name, icon or address changes. It is built with Bubblewrap and **must be signed with the same key as the first version**, or phones refuse the update. The key file and its password are held outside this repository and are handed to SR&C in person. Steps are in [docs/FIELD_APP.md](../FIELD_APP.md#getting-the-app).

### Replace the sample data

The live site still shows sample projects, businesses and figures. Public pages say "Sample data" until a report on a real project is approved.

**The label is not a filter.** Approved reports on sample projects still count in some public totals, such as people served, after the label goes away (`services/results.js`). Clear the sample reports first:

1. In admin, Field Work › Review Queue › **Approved**: press **Move back to review**, then **Reject**, on every report from a sample project. (An admin can also remove them under Data Tables › Field Entries.)
2. Programs › Projects: open each project marked **Sample, not a real project** and mark it finished, or delete it once nothing is linked to it.
3. Add SR&C's real projects and businesses (Programs › Projects › **New project**).
4. Approve the first real reports from the field.
5. Check the home page, Our work, Businesses, the impact map and Accountability. The figures should match the Approved tab of the Review Queue.

Do not run `npm run seed` on the live database. It empties inquiries, contacts, field reports, projects and donations, and every row linked to them, before loading sample data.

### Pause the site to stop the bill

Between uses, the bill can drop to about $1 a month with no data lost:

1. Take a snapshot.
2. Save the environment's configuration: Elastic Beanstalk › `srca-prod` › Actions › **Save configuration**. Also keep a copy of the environment properties somewhere private.
3. Terminate the environment `srca-prod` (Elastic Beanstalk keeps the application and its versions).
4. Stop the database `srca-db`. AWS starts a stopped database again by itself after 7 days, so stop it again or snapshot and delete it for a longer pause.

To come back: start the database, create the environment again from the saved configuration, set the environment properties, deploy the last version, and point DNS at the new load balancer.

### Dates to put in a calendar

| What | When | What to do |
|---|---|---|
| Domain `solomonrise.org` | Yearly, at Network Solutions | Renew. If it lapses, the site and email stop |
| HTTPS certificate | Renews by itself | Nothing, while the DNS validation record stays in Route 53 |
| Dependabot pull requests | Weekly | Review, test, merge, deploy |
| Platform updates | Monthly | Apply after a snapshot |
| Restore test | Twice a year | See above |
| Old application versions and snapshots | Every few months | Beanstalk's clean-up rules are switched off, so every deploy file and every `srca-db-before-...` snapshot stays (and is billed) until someone deletes it. Keep the last few |
| Staff accounts | Every three months | Deactivate people who left. Check who is an admin |
| AWS bill | Monthly | Expect about $52. Look into anything higher |
| Data retention | Daily, by itself | Decoy hits older than 90 days and closed inquiries older than 3 years are deleted |
