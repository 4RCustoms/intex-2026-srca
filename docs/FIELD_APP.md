# Field app

An installable web app at **/field/** for SRCA staff on low-cost Android phones. It works with no signal: reports are saved on the phone and sent when signal returns. Every report waits in the admin **Review Queue** (`/admin/review`). Only approved reports count in the public numbers.

## What staff can record

| Report | Figures | Feeds |
|---|---|---|
| Project visit | a note (required) | review only |
| People served | people served | home and pillar totals |
| Business report | workers, hours, money in, money out (SBD) | business pages |
| School report | students enrolled, tuition paid (SBD) | Education page |
| Story | title, the story, who agreed to share it | success stories (after consent) |

Each report can also carry a GPS location (works without signal, needs open sky) and up to 6 photos. A photo marked "shows people" asks who gave permission, and a guardian when children are in it; that becomes a normal consent event (`target_key` `field:<photo_id>`).

## How it works

- `routes/field/index.js`: the app page, service worker, manifest and the API.
- `views/field/app.ejs`: the app's single page (no shared layout, no web fonts).
- `public/field/store.js`: reports and photos in IndexedDB, and sending. Loaded by the page and by the service worker.
- `public/field/app.js`: the list and form screens.
- `views/field/sw.js`: keeps the app on the phone; sends in the background when Android allows it. Served at `/field/sw.js` so it only controls `/field/` and never touches the public site. Its cache name is a hash of the app's files, so phones only re-download when the app actually changed.
- `services/fieldEntries.js`: the server-side checks, and metadata removal for photos.
- `routes/admin/review.js`, `views/admin/review.ejs`: the Review Queue and staff-only photo URLs.
- Migration `20261203_01_field_app.js`: `recorded_by`, `recorded_at` on `field_entries`; new `field_photos` table.

**No duplicates:** the phone makes each report's and photo's ID when staff press Save. The server ignores an ID it already has, so a retried send changes nothing.

**Order of sending:** all waiting reports first (small, get through on weak signal), then photos one at a time. A dropped connection only repeats the photo that was sending.

**Photos:** shrunk on the phone to 1280 px JPEG (about 70–200 KB). Drawing them on a canvas drops location and camera data; the server removes metadata blocks again. Photos are stored in PostgreSQL (`field_photos.bytes`) because Beanstalk instances are replaced on each deploy. Move them to S3 if volume grows.

**Sign-in (separate from admin):** staff sign in at `/field/login` with their usual email, password and authenticator code. That starts a field-only sign-in (`services/fieldSessions.js`, table `field_sessions`):
- its own cookie, `srca.field`, sent only to `/field` addresses, so it can never open admin, and the admin session is not accepted by the field app;
- it lasts 72 hours from sign-in and is not extended by use. If it expires, reports stay on the phone and the app shows "Sign in to send";
- only a hash of the token is stored.
Any active staff account can send reports (they all go to review). Approving needs editor or admin.

**Sign-out:** the Sign out button sends anything waiting, says if a report still could not be sent ("1 report has not been sent yet. It stays on this phone and will be sent the next time someone signs in here. Sign out?"), and ends the sign-in on the server. **Nothing saved on the phone is deleted** (Megan, 2 Dec 2026): reports, photos and the project list stay in IndexedDB. Offline, the phone remembers the sign-out and finishes it with the server before sending anything once there is signal.

Known trade-off: reports don't record who made them on the phone; the server stamps `recorded_by` from whoever is signed in when they are sent. On a phone shared by two staff, one person's unsent reports could be sent under the next person's name. Megan chose this over deleting unsent reports.

## API

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/field/api/projects` | none | Same projects the public site lists; the phone keeps a copy |
| GET | `/field/api/me` | staff | 401 if signed out |
| POST | `/field/api/entries` | staff | JSON. 201 saved, 200 already had it, 400 `{ errors }` |
| PUT | `/field/api/photos/:photoId?entry_id=…` | staff | JPEG body, 4 MB max. 404 means send the report first |

## Demo (the acceptance test)

1. On a phone (or Chrome), open `https://solomonrise.org/field/`, sign in, and press **Install app**.
2. Turn on airplane mode. Record 10 reports, each with a photo.
3. Turn airplane mode off. The strip shows "Sending…" then "All reports sent."
4. In admin, open **Review Queue**: all 10 are there with photos. Approve one and its figures appear on the public site.

Tested locally on 2026-12-01: 10 reports with photos saved with the server stopped, all 10 arrived after restart with 10 photos, two extra sends at the same moment created no duplicates.

## Getting it into the Google Play Store (later)

The app is already a Play Store-ready web app (installable, works offline, has a manifest and maskable icon). Google Play accepts it wrapped as a Trusted Web Activity, so the same code serves the website and the store app and an update to the site updates the app.

1. Google Play developer account ($25 once). Register as an **organisation** (needs a D-U-N-S number) if possible: new personal accounts must run a closed test with 12 testers for 14 days before publishing.
2. Build the Android package with Bubblewrap: `npx @bubblewrap/cli init --manifest https://solomonrise.org/field/manifest.webmanifest`, then `bubblewrap build`. Package name: `org.solomonrise.field`.
3. Set `ANDROID_CERT_SHA256` (the signing key fingerprint from Play Console → App integrity) on Beanstalk. `/.well-known/assetlinks.json` then answers and the app opens without a browser bar.
4. Upload the `.aab`, add the store listing and privacy policy link (`/privacy`), and the data safety form (collects location and photos, sent to SRCA only).

## Not built yet

- Editing a report after it has been sent, and the conflict screen (two people editing the same record). Today a sent report cannot be changed on the phone, so nothing can be overwritten.
- Field photos are not yet listed on the admin consent screen or used on public pages.
