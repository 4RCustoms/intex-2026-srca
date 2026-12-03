# How the code connects to the infrastructure

One Node.js (Express) app serves everything: the public site, the staff admin site (`/admin`) and the offline field app (`/field/`). It runs on AWS in `us-east-2` and stores its data in PostgreSQL. This page follows a request from a visitor's browser to the database, and then lists every outside service with the files that use it.

For the network itself (VPC, subnets, security groups) see `infra/README.md` and `infra/vpc.yaml`. For settings and deploys see "Production settings" and "Deploying" in `docs/INTEGRATION.md`.

## A request, start to finish

```
Visitor's browser
   │  https://solomonrise.org            (DNS points the domain at the load balancer)
   ▼
Application Load Balancer                public subnets, us-east-2a and us-east-2b
   │  holds the HTTPS certificate; HTTP is redirected to HTTPS (set up in AWS, not in this repo)
   │  security group srca-alb-sg: ports 80 and 443 open to the internet
   ▼
EC2 instance(s) run by Elastic Beanstalk  app "srca", environment "srca-prod", Node 22, t3.micro
   │  security group srca-app-sg: port 80, from the load balancer only
   │  nginx (Beanstalk's) → node app.js
   ▼
PostgreSQL on Amazon RDS                  private subnets, no route to the internet
      security group srca-db-sg: port 5432, from the app servers only
```

1. **The load balancer** checks `GET /health` (`app.js`) to know an instance is alive. That route always answers 200, on any host name, because the load balancer calls it by IP address. The path is set in `.ebextensions/01-env.config`.
2. **nginx** on each instance passes the request to Node. Its only setting in this repo is the upload size limit (`.platform/nginx/conf.d/upload_size.conf`). Compression is done in `app.js`, not nginx, because a second gzip setting stopped nginx starting (outage of 2026-12-01).
3. **`app.js`** runs every request through, in order:
   - security headers (`services/securityHeaders.js`);
   - compression;
   - static files from `public/`;
   - form parsing;
   - the staff session;
   - the redirect to one canonical address (`CANONICAL_HOST`, so `www.` and the Beanstalk URL go to `solomonrise.org`);
   - then the routers in `routes/`.
   `app.set('trust proxy', 2)` makes Express read the visitor's real address from the `X-Forwarded-For` header, past the two proxies in front of it (the load balancer, then nginx on the server), so rate limits count visitors, not the load balancer.
4. **Routes** (`routes/public`, `routes/admin`, `routes/field`) read and write the database through one shared Knex pool (`db/knex.js`, settings in `knexfile.js`). Pages are drawn on the server from `views/` (EJS).
5. **Sessions are stored in the database** (table `staff_sessions`, via `connect-pg-simple` in `app.js`), not in an instance's memory. With more than one instance behind the load balancer, any instance can serve a signed-in staff member. The field app has its own session table (`field_sessions`, `services/fieldSessions.js`).

## Every outside service, and the code that uses it

| Service | What it is for | Code | Settings (Beanstalk environment properties) |
|---|---|---|---|
| **Elastic Beanstalk** | Runs and scales the app; deploys new versions | `.ebextensions/01-env.config` (environment settings, health check), `.platform/hooks/prebuild/00_swap.sh` (adds swap so `npm install` fits in 1 GB), `.platform/hooks/postdeploy/01_migrate.sh` and `.platform/confighooks/postdeploy/01_migrate.sh` (run database migrations after each deploy or settings change) | `NODE_ENV`, `SITE_URL`, `CANONICAL_HOST` |
| **RDS PostgreSQL** | All data: inquiries, contacts, pages, field reports, staff accounts, sessions, audit log | `knexfile.js` (connection), `db/knex.js` (the one pool), `db/migrations/` (the schema; `docs/ERD.md` and `db/srca.sql` are generated from it) | `RDS_HOSTNAME`, `RDS_PORT`, `RDS_DB_NAME`, `RDS_USERNAME`, `RDS_PASSWORD` |
| **Secrets Manager** | Keeps the real database password and app secrets (`srca/database/app`, `srca/app/secrets`). Their values are copied onto the Beanstalk environment; the code only ever reads environment variables. | none directly | `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, the `RDS_*` values |
| **S3** | The home-page film (bucket `srca-media-…`, `public/` prefix) and uploaded photos and videos | `services/film.js` (film addresses), `services/cms/media.js` (`putFile`, `deleteFiles`, `urlFor`), `services/securityHeaders.js` (allows those addresses in the page) | `MEDIA_BUCKET`, `AWS_REGION` |
| **SES** | Inquiry auto-replies, staff notices, security alert emails | `services/email.js` (`deliver`), `services/decoyAlerts.js` | `EMAIL_PROVIDER=ses`, `AWS_REGION`, `EMAIL_FROM`, `STAFF_NOTIFY_EMAIL`, `PUBLIC_BASE_URL` |
| **IAM instance role** | Lets the app use S3 and SES with no access keys in code or settings | used implicitly by the AWS SDK in `services/cms/media.js` and `services/email.js` | none |
| **CloudFormation** | Describes the network so it can be re-created | `infra/vpc.yaml` (imported as stack `srca-network`) | none |
| **Google Gemini API** | The public chat guide and "Draft with AI" replies | `services/gemini.js` (the one place that calls Google), `services/publicChatbot.js`, `services/replyDraft.js` | `GEMINI_API_KEY`, `GEMINI_MODEL` |
| **Google Maps JavaScript API** | The impact map, loaded in the visitor's browser. Without a key the page uses its own drawing of the islands (`services/map.js`), so it still works. | `routes/public/index.js` (passes the key to the page), `views/public/impact-map.ejs`, `public/js/site.js` (`initImpactMap`) | `GOOGLE_MAPS_API_KEY` |
| **Canarytokens** | Alerts if the trap AWS key is ever used | `routes/public/canaryHook.js`, `services/canary.js` | `CANARY_WEBHOOK_SECRET`, `CANARY_CONTACT_EMAIL` |

## Where to change things

- **A new setting:** read it from `process.env` in code, add it to the "Production settings" table in `docs/INTEGRATION.md`, and set it on the Beanstalk environment (secret values go in Secrets Manager first).
- **A new table or column:** add a new file in `db/migrations/`. It runs on the next deploy (`postdeploy/01_migrate.sh`). Then re-run `node tools/export-erd.js` and `node tools/export-sql.js`.
- **A new outside service:** call it from one file in `services/`, list it in the table above, and allow its address in `services/securityHeaders.js` if the browser loads anything from it.
