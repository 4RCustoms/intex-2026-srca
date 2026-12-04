# Field app

An installable web app at **/field/** for SRCA staff on low-cost Android phones. It works with no signal: reports are saved on the phone and sent when signal returns. Every report waits in the admin **Review Queue** (`/admin/review`). Only approved reports count in the public numbers.

## What staff can record

Three records (the full rules are in `docs/FIELD_APP_V2.md`; Business is section I):

| Record | What it holds | Feeds |
|---|---|---|
| Project Visit | status (on track, needs attention, complete), a short update, photos | review; the map shows the newest approved update |
| People Served | named people from the saved list, or a headcount; a service. On an Education project also money spent: school fees or school supplies and an amount, with a receipt photo | home and pillar totals; spending totals on the Review Queue |
| Business | only on a business project. Optional monthly numbers (workers, hours, money in, money out, SBD) and rows of materials and other costs and of wages, added up by the server. A receipt photo. No public update: its words go in "Other notes" | business pages and the map from the monthly numbers; spending totals on the Review Queue. Never people served |

A Project Visit or People Served record can carry a story ("Share as a story"), which waits for review as its own row.

Each record can also carry a GPS location (works without signal, needs open sky) and up to 6 photos. When the phone cannot read its location, staff type where they are instead ("Where are you? (village, street or building)"). That text is for the office only. A photo marked "shows people" asks who gave permission, and a guardian when children are in it; that becomes a normal consent event (`target_key` `field:<photo_id>`). A receipt photo never shows on a public page and carries no consent.

Names of people served are private: only a signed-in field account gets the list, and the Review Queue shows names to admins only.

Reports saved by the old app (five report types) still send and are still accepted. So does a Project Visit with monthly numbers from a phone still on the app from before Business records. Rows already saved as People Served with materials or wages are kept as they are and still show in the Review Queue as "People served" with their tables.

## The screens

- A top bar that stays in view: the logo, and a dot with the word Online or Offline.
- Three tabs at the bottom: **Home** (Visit a project, Serve people, Business when the project list has a business, Sign out), **To send** (reports and photos not yet sent, each with its state and the reason, and a count on the tab), **My entries** (sent reports, kept for 30 days).
- "Which project?" is one list from A to Z, with a search box when there are more than 12 projects.
- "How is the project going?" is three coloured buttons in one row: On track (yellow), Needs attention (red), Complete (green).
- **Two versions**: if the office already has a report and the copy on the phone is different, the phone lists each item that differs and staff keep the phone's or the office's. What they keep from the phone goes to the office as a correction. See `docs/FIELD_APP_V2.md`, section H.

## How it works

- `routes/field/index.js`: the app page, service worker, manifest and the API. `routes/field/auth.js`: sign-in, sign-out, "who am I".
- `services/fieldPeople.js`: saving a Project Visit, People Served or Business record with its people, workers and spending rows.
- `views/field/app.ejs`: the app's single page (no shared layout, no web fonts).
- `public/field/store.js`: reports and photos in IndexedDB, and sending. Loaded by the page and by the service worker.
- `public/field/app.js`: the list and form screens.
- `views/field/sw.js`: keeps the app on the phone; sends in the background when Android allows it. Served at `/field/sw.js` so it only controls `/field/` and never touches the public site. Its cache name is a hash of the app's files, so phones only re-download when the app actually changed.
- `services/fieldEntries.js`: the server-side checks, and metadata removal for photos.
- `routes/admin/review.js`, `views/admin/review.ejs`: the Review Queue and staff-only photo URLs.
- Migrations `20261210_01_field_a_place_text.js` (`field_entries.place_text`) and `20261210_01_field_b_corrections.js` (table `field_entry_corrections`).
- Migration `20261211_02_field_business_record.js`: allows `record_type` `business` (only the check changes).
- Migration `20261203_01_field_app.js`: `recorded_by`, `recorded_at` on `field_entries`; new `field_photos` table. Migrations `20261208_01` to `_03`: the employee role, phone details on `field_sessions`, and the tables `people`, `workers`, `entry_people`, `entry_materials`, `entry_wages`.

**A sent report is never overwritten.** A change that reaches the office after the report did becomes a correction. It waits in the Review Queue beside the report, where an admin presses **Accept correction** (the report changes, and the Audit Log keeps the before and after) or **Dismiss correction**.

**No duplicates:** the phone makes each report's and photo's ID when staff press Save. The server ignores an ID it already has, so a retried send changes nothing.

**Order of sending:** all waiting reports first (small, get through on weak signal), then photos one at a time. A dropped connection only repeats the photo that was sending.

**Photos:** shrunk on the phone to 1280 px JPEG (about 70–200 KB). Drawing them on a canvas drops location and camera data; the server removes metadata blocks again. Photos are stored in PostgreSQL (`field_photos.bytes`) because Beanstalk instances are replaced on each deploy. Move them to S3 if volume grows.

**Sending is automatic.** There is no Send button. The app sends when it opens, when signal returns, when it comes back to the front, right after Save, once a minute while something waits, and in the background when Android allows it.

**Sign-in (separate from admin):** field staff sign in at `/field/login` with email and password only. There is no authenticator code in the field app. That starts a field-only sign-in (`services/fieldSessions.js`, `routes/field/auth.js`, table `field_sessions`):
- only **Field employee** and **Admin** accounts can sign in. An editor or viewer is refused. A field employee can never sign in at `/login`;
- its own cookie, `srca.field`, sent only to `/field` addresses, so it can never open admin, and the admin session is not accepted by the field app;
- one sign-in per phone. It lasts 400 days and is renewed whenever the app talks to the server, so in practice it does not end on its own;
- it ends when the person signs out, or when an admin deactivates the person, changes their role, resets their password, or presses **End this phone** on Active sessions. Reports stay on the phone and the app shows "Sign in to send";
- only a hash of the token is stored.

**Field employee accounts:** an admin adds one on **Accounts** ("Add a field employee") and types the starting password, then tells the person. **Reset password** in their row sets a new one and signs out their phones. Office accounts (admin, editor, viewer) keep the setup link.

**Who recorded it:** the phone stamps each saved report with the person signed in at the time (`recorded_by`). The server always sets `sent_by` from the sign-in that sent it. The Review Queue shows both when they differ.

**Sign-out:** the Sign out button sends anything waiting, says if a report still could not be sent ("1 report has not been sent yet. It stays on this phone and will be sent the next time someone signs in here. Sign out?"), and ends the sign-in on the server. **Nothing saved on the phone is deleted** (Megan, 2 Dec 2026): reports, photos and the project list stay in IndexedDB. Offline, the phone remembers the sign-out and finishes it with the server before sending anything once there is signal.

## API

Signed out, every address below answers `401 { "error": "Sign in to send reports." }`.

| Method | Path | Notes |
|---|---|---|
| POST | `/field/login` | Form: email, password. 303 to `/field/` |
| POST | `/field/logout` | 204. Safe to repeat |
| GET | `/field/api/me` | `{ staff_user_id, name, role }`. Sends the cookie again |
| GET | `/field/api/projects` | Projects with `pillar_slug` and `is_business`; the phone keeps a copy |
| GET | `/field/api/people`, `/field/api/workers` | The saved lists for the pickers |
| POST | `/field/api/entries` | JSON, 256 KB max. 201 saved, 200 already had it (with `office`, the office's copy, for the account that recorded or sent it), 400 `{ errors }`. `place_text` is optional |
| POST | `/field/api/entries/:entryId/corrections` | JSON `{ correction_id, fields }`. 201 saved, 200 already had it, 404 send the report first, 400 `{ errors }` |
| PUT | `/field/api/photos/:photoId?entry_id=…&kind=photo|receipt` | JPEG body, 4 MB max. 404 means send the report first |

## Getting the app

- Any phone: open `https://solomonrise.org/field/` and press **Install app** (Android) or Share, then "Add to Home Screen" (iPhone).
- Android download: `GET /field/app.apk` sends `public/field/app.apk` as `SRC-Field.apk`. The file is in the repo (1.5 MB, version 1.0.0, Android 7 and newer). It is a Trusted Web Activity built with Bubblewrap 1.27.0 from `twa-manifest.json` values: package `org.solomonrise.field`, start `/field/`. The signing key is kept outside the repo by Jordan; every later version must be signed with the same key. Its fingerprint is the default in `routes/field/index.js`, so `/.well-known/assetlinks.json` answers with no setting. Until it is there, the address opens `/field/`, so the link on the sign-in page never breaks.

## Checking it

`node tools/field-v2-check.js` runs the whole flow against a local server and a throwaway local database (see the top of the file).

## Demo (the acceptance test)

1. On a phone (or Chrome), open `https://solomonrise.org/field/`, sign in with a field employee account, and press **Install app**.
2. Turn on airplane mode. Record 10 reports, each with a photo.
3. Turn airplane mode off. The reports send on their own; the strip ends on "All 10 reports are sent."
4. In admin, open **Review Queue**: all 10 are there with photos. Approve one and its figures appear on the public site.

Tested locally on 2026-12-01: 10 reports with photos saved with the server stopped, all 10 arrived after restart with 10 photos, two extra sends at the same moment created no duplicates.

Tested locally on 2026-12-02 (v2): `tools/field-v2-check.js` passes against a development and a production-shaped server. The phone's own `store.js`, run under node with no signal and then with signal, sent 14 saved reports to the real server in one run with no duplicates. Not yet run on a real phone: the service worker (opening with no signal, background sending), the Android install prompt, the camera and GPS.

Tested locally on 2026-12-03: `tools/field-v2-check.js` passes with the place and correction checks. The phone's `store.js`, run under node against the real local server, handled lost answers, two versions and corrections (33 checks). The new screens were checked in a desktop browser at 360 by 740. Not run: the service worker, and any real phone.

Tested on a real phone during the build week: Jordan ran the field app on his own phone in airplane mode and on slow 3G. The two entries above are the scripted checks and were written before that.

## Getting it into the Google Play Store (later)

The app is already a Play Store-ready web app (installable, works offline, has a manifest and maskable icon). Google Play accepts it wrapped as a Trusted Web Activity, so the same code serves the website and the store app and an update to the site updates the app.

1. Google Play developer account ($25 once). Register as an **organisation** (needs a D-U-N-S number) if possible: new personal accounts must run a closed test with 12 testers for 14 days before publishing.
2. Build the Android package with Bubblewrap: `npx @bubblewrap/cli init --manifest https://solomonrise.org/field/manifest.webmanifest`, then `bubblewrap build`. Package name: `org.solomonrise.field`.
3. Set `ANDROID_CERT_SHA256` (the signing key fingerprint from Play Console → App integrity) on Beanstalk. `/.well-known/assetlinks.json` then answers and the app opens without a browser bar.
4. Upload the `.aab`, add the store listing and privacy policy link (`/privacy`), and the data safety form (collects location and photos, sent to SRCA only).

## Not built yet

- "Approved" or "returned by the office" shown on the phone, and a forgot-password page (an admin resets it).
- Opening a sent report on the phone to edit it. The Two versions screen covers a change that was made before the phone knew the report had been sent; it does not cover two people editing the same record on two phones.
- Telling the phone whether the office accepted or dismissed a correction.
- Field photos are not yet listed on the admin consent screen or used on public pages.
