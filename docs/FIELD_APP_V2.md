# Field app v2: the contract

Five builders work from this page at the same time, on five branches, without talking. If this page and the code disagree, this page wins. If this page is silent, pick the smallest thing that works and say so in your report.

Line numbers are for commit `b8d8873` (the start of `feature/field-install-admin-v2`). Money is Solomon Islands dollars (SBD) unless a name ends in `Usd`.

**Changed on 3 Dec 2026:** section H at the end describes the layout changes, the place in words, and the "Two versions" screen with corrections. Where section H and an older line disagree, section H wins.

**Business record (proposed 3 Dec 2026, waiting for Megan's OK):** section I adds a third record, Business, and moves wages, materials, other costs and monthly numbers onto it. Where section I and an older line disagree, section I wins.

**Decisions already made (not open):** field sign-in is email and password only; one sign-in per phone lasts 400 days and renews on use; new role `employee` is field-only; an admin types an employee's password; the two-record app (Project Visit, People Served) is built for real; no editing of a sent report and no conflict screen; sending is automatic, no "Send now"; every field page is under 1 MB (aim under 200 KB), no web fonts, no frameworks, no emoji; email goes through Amazon SES from `info@solomonrise.org`; the page builder files do not change by one byte.

## A. Migrations

Three new files in `db/migrations`, in this order. Each has a working `down()`. No file runs a query when it is loaded.

**Deploy rule:** the new code serves for a moment before these run. No module may read a new column or table while the app starts. A request that fails in that short window is accepted.

### `20261208_01_employee_role.js` (P1)

The check is named `staff_users_role_check` (confirmed in `db/srca.sql:935`).

```sql
-- up
ALTER TABLE staff_users DROP CONSTRAINT staff_users_role_check;
ALTER TABLE staff_users ADD CONSTRAINT staff_users_role_check
  CHECK (role IN ('admin', 'editor', 'viewer', 'employee'));
-- down
UPDATE staff_users SET role = 'viewer', is_active = false WHERE role = 'employee';
-- then drop the check and add it back with the three old roles
```

Do not write `DROP CONSTRAINT IF EXISTS`: a wrong name must fail loudly. `down` switches employees off because a field-only person must not turn into an admin-side viewer.

### `20261208_02_field_session_devices.js` (P1)

`field_sessions` gains:

| Column | Type | Null | Default | Why |
|---|---|---|---|---|
| `device_label` | `text` | yes | none | "Chrome on Android", from `signInAudit.browserLabel` at sign-in |
| `last_used_at` | `timestamptz` | yes | none | set at sign-in, then at most once an hour |

Plus index `field_sessions_staff_user_id_index` on `(staff_user_id)`. One phone is one row: it is listed by `field_session_id` and ended by setting the existing `revoked_at`. `expires_at` stays and now means "400 days after the last use". `down` drops the index and both columns.

### `20261208_03_field_two_records.js` (P2)

Nothing existing is dropped or renamed. Every new column on `field_entries` is nullable with no default, so old rows are untouched and keep counting as they do today.

**`field_entries` gains** (use `t.enu` inside `alterTable`; tried on a throwaway database, PostgreSQL names each check `field_entries_<column>_check` and the foreign keys `field_entries_parent_entry_id_foreign` and `field_entries_sent_by_foreign`):

| Column | Type | Allowed values / rule |
|---|---|---|
| `record_type` | `text` | `visit`, `served`. Null on old rows and on story rows |
| `parent_entry_id` | `uuid` | FK `field_entries.entry_id` `ON DELETE SET NULL`. Set on a story row made from a record. Indexed |
| `sent_by` | `integer` | FK `staff_users.staff_user_id`. The account whose sign-in sent it |
| `visit_status` | `text` | `on_track`, `needs_attention`, `complete` |
| `business_month` | `date` | First day of the month the monthly numbers are for |
| `served_mode` | `text` | `named`, `headcount` |
| `activity_kind` | `text` | `service`, `funded` |
| `spending_type` | `text` | `school_fees`, `school_supplies` |
| `amount` | `numeric(12,2)` | Total spent on a funded record. Check `amount >= 0`, added with `ALTER TABLE … ADD CONSTRAINT field_entries_amount_check`. The server never stores more than 100,000,000 (check 17), so the column cannot overflow |
| `extra_note` | `text` | "Other notes". Office only, never public |

**`field_photos` gains** `kind text NOT NULL DEFAULT 'photo'`, check `kind IN ('photo', 'receipt')` named `field_photos_kind_check`.

**New tables.** Every `uuid` key below is made on the phone. All five get `ENABLE ROW LEVEL SECURITY`, like the existing field tables.

`people` (people served; names are private)

| Column | Type | Rule |
|---|---|---|
| `person_id` | `uuid` | Primary key |
| `person_no` | `serial` | `NOT NULL UNIQUE`. Made by the server. Shown as `P-0142` |
| `first_name` | `varchar(60)` | `NOT NULL` |
| `family_name` | `varchar(80)` | `NOT NULL`. Family or village name |
| `age_group` | `text` | `NOT NULL`, check `adult` or `child` |
| `consent_given_by` | `varchar(120)` | `NOT NULL`. Who agreed (a parent or guardian for a child). Sent by the phone as `consent_by` |
| `consent_given_at` | `date` | `NOT NULL`. Sent by the phone as `consent_at` |
| `created_by` | `integer` | `NOT NULL`, FK `staff_users` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `removed_at` | `timestamptz` | Null. Set by hand for now; no screen this round |

`workers` (paid workers; never counted as people served): `worker_id uuid` primary key, `full_name varchar(120) NOT NULL`, `created_by integer NOT NULL` FK `staff_users`, `created_at timestamptz NOT NULL DEFAULT now()`.

`entry_people`: `entry_id uuid NOT NULL` FK `field_entries` `ON DELETE CASCADE`, `person_id uuid NOT NULL` FK `people`, primary key `(entry_id, person_id)`, index on `(person_id)`.

`entry_materials`: `material_id uuid` primary key, `entry_id uuid NOT NULL` FK `field_entries` `ON DELETE CASCADE`, `item varchar(120) NOT NULL`, `quantity numeric(10,2) NOT NULL` check `> 0`, `unit_price numeric(12,2) NOT NULL` check `>= 0`, index on `(entry_id)`.

`entry_wages`: `wage_id uuid` primary key, `entry_id uuid NOT NULL` FK `field_entries` `ON DELETE CASCADE`, `worker_id uuid NOT NULL` FK `workers`, `hours numeric(7,2) NOT NULL` check `> 0`, `amount numeric(12,2) NOT NULL` check `>= 0`, index on `(entry_id)`.

`down`: drop `entry_wages`, `entry_materials`, `entry_people`, `workers`, `people` (in that order, because of the foreign keys); drop `field_photos.kind`; drop the ten new `field_entries` columns. Rows the new app made stay: their `entry_type` is one the old check already allows.

### How the two records sit on the existing table

The `entry_type` check does **not** change. `entry_type` keeps meaning "which public figure this row feeds". `record_type` says which form made it.

| What staff saved | `record_type` | `entry_type` | Existing columns used |
|---|---|---|---|
| Project Visit | `visit` | `visit` | `note` = the status update |
| Project Visit to a business, with monthly numbers | `visit` | `business_metrics` | `employees`, `hours_worked`, `monthly_revenue`, `monthly_costs`, `note` |
| People Served, headcount | `served` | `people_served` | `people_served` = the headcount, `note` = what was done |
| People Served, named people | `served` | `people_served` | `people_served` = how many names are on this record |
| People Served, funded, School fees | `served` | `people_served` | as above, and `tuition_paid` = `amount` |
| "Share as a story" on either record | null | `story` | a second row: `story_title`, `note` = the story, `parent_entry_id` |

- **Business numbers:** storing a visit with monthly numbers as `business_metrics` means `latestBusinessMetrics()`, the business pages and the map read it with no change.
- **Stories:** a story is its own row with its own ID, exactly like today's Story report. `results.stories()`, the consent screen and old stories need no change. It is reviewed on its own, so approving a visit never publishes a story.
- **School reports:** the new app does not create `school_report`. Old ones keep feeding "Students enrolled" and "Tuition paid". A School fees record writes its amount to `tuition_paid` too, so "Tuition paid" keeps growing (the accountability page already sums `tuition_paid` on every approved row, so it picks this up with no edit).
- **Old phones:** a body with no `record_type` is checked by the existing `checkEntry`, unchanged, for all five old types. Reports saved by the old app still send.
- **Pillar** always comes from the project. No payload carries it.
- **`note` can become public** (the map shows the newest approved note for a place, as today). `extra_note` never does.

## B. Roles and access

| Role | Admin sign-in (`/login`) | Field sign-in (`/field/login`) | Sees names of people served |
|---|---|---|---|
| `admin` | Yes: email, password, authenticator code | Yes: email, password | Yes, in the Review Queue and the field app |
| `editor` | Yes | No | No. Sees `P-0142` numbers and counts |
| `viewer` | Yes | No | No. Same as editor |
| `employee` | No, never | Yes: email, password | Only in the field app's saved list |

`employee` is added to `ROLES` and `ROLE_LABELS` (`'Field employee'`) only. It is **not** added to `ROLE_LEVEL` (`services/staffAuth.js`), `LEVEL` (`services/adminNav.js`) or `routes/admin/data.js`, so `requireRole` keeps refusing it everywhere.

### `POST /login` for an employee (P1, `routes/admin/index.js`)

- An account with `canUseAdmin(role) === false` never reaches `req.session.regenerate`. No admin session is ever made for it, even if it still has an authenticator from an earlier role.
- Active, not locked, password right: status **403**, the sign-in page again with the error `This account is for the field app only. Open the field app to sign in.` Audit: `signInAudit.recordFailure(staffUser, 'field_only', req)`. This check sits right after `passwordMatches` is known (line 62) and before the `authenticated` test (line 73). Today an employee would fall into the failure branch there, because it has no authenticator, and a right password would count towards a lockout. No failure is counted for this 403.
- Password wrong, locked or inactive: the normal failure path, unchanged (generic 401 message, lockout count).
- `GET /signin` redirects 302 to `/login`.
- `routes/admin/workspaces.js`: the first `/admin` check refuses a signed-in role with `canUseAdmin(role) === false` with the usual 403 page, before the sidebar loads.

### `POST /field/login` (P1, `routes/field/auth.js`)

Form fields `email`, `password`. Any `totp_code` is ignored. No `_csrf` (the CSRF check covers `/admin` only; the cookie is `SameSite=Strict`). Keep the limit of 10 tries per 15 minutes per address.

| Case | Status | What happens |
|---|---|---|
| Employee or admin, active, password right, not locked | 303 to `/field/` | Session row and `sign_in_field` audit row in one transaction; cookie set; failure count cleared |
| Editor or viewer, password right | 401 | The same sentence as any refusal (a different answer would confirm the password). Audit `sign_in_failed`, reason `field_role`. No failure counted |
| Locked, any password | 401 | The same sentence as any refusal, right password or not; nothing is counted while locked. Audit reason `locked` |
| Anything else | 401 | Error `Those sign-in details were not accepted. After several failed tries an account is locked for 15 minutes. Only field accounts can sign in here.` A real, unlocked account gets `loginLockout.recordFailure`. Audit reason `password` or `inactive` |

The sign-in view gets `{ error, email, days: 400 }` and reads `fieldVersion` from `res.locals`. P1 also passes `hours: 9600` so the old view still renders on P1's branch; the integrator removes it after P3's view is merged.

### Helper names

**`services/fieldSessions.js`** (P1) exports:

| Name | Contract |
|---|---|
| `COOKIE` | `'srca.field'` |
| `FIELD_DAYS` | `400` |
| `cookieOptions()` | `{ httpOnly: true, secure: <production>, sameSite: 'strict', path: '/field', maxAge: 400 days }` |
| `readToken(req)` | The cookie's token, or `''` |
| `authenticate(email, password)` | No code, two arguments. Returns `{ ok: true, staffUser }` or `{ ok: false, reason: 'invalid', why, staffUser }`. `reason` is always `invalid`, because with no authenticator code any other answer would tell a guesser the password was right. `why` is for the Audit Log only: `locked`, `field_role`, `password`, `inactive`, or null for an unknown email. Uses `loginLockout.isLocked`, `recordFailure`, `recordSuccess`. Spends the same hashing work for an unknown email |
| `create(staffId, req)` | Inserts the session (`device_label` from the user agent, `last_used_at` now, `expires_at` now + 400 days) and the `sign_in_field` audit row in one transaction. Returns `{ token, sessionId }`. Only the SHA-256 of the token is stored |
| `lookup(token)` | Takes the token string, not `req` (today it takes `req`; `routes/field/auth.js` is the only caller after the merge). Returns null, or `{ staffUser, sessionId, renew }`. Needs: token hash matches, `revoked_at` null, `expires_at` in the future, account active, `canUseField(role)`. If `last_used_at` is null or more than one hour old, it sets `last_used_at` to now and `expires_at` to now + 400 days, and returns `renew: true` |
| `renewCookie(res, token)` | Sends the same cookie again with a fresh 400-day life |
| `revokeCurrent(token)` | Ends this one sign-in (the Sign out button) |
| `revokeAllFor(staffId, trx)` | Sets `revoked_at` on every live sign-in of that person. Returns how many |
| `revokeOne(sessionId, trx)` | Ends one phone. Returns `{ field_session_id, staff_user_id, device_label }`, or null if it was not live |
| `listFor(staffIds)` | Live sign-ins for those people (`null` = everyone): `field_session_id`, `staff_user_id`, `device_label`, `created_at`, `last_used_at`, newest use first |

**`services/staffAccounts.js`** (P1):

- `ROLES = ['admin', 'editor', 'viewer', 'employee']`, `ROLE_LABELS.employee = 'Field employee'`.
- `canUseAdmin(role)`: true for `admin`, `editor`, `viewer`.
- `canUseField(role)`: true for `employee`, `admin`.
- `endSessions(staffUserId, keepSid, trx)` also ends every field sign-in of that person, always, even when `keepSid` is passed. It runs the `UPDATE field_sessions` itself: `staffAccounts` must not require `fieldSessions` (that would be a require loop, because `fieldSessions` needs `canUseField`). Its four callers (role change, deactivate, setup link used, own password change) need no edit.

**`routes/field/auth.js`** (P1, new) exports `{ router, requireStaff }`. `requireStaff` sets `req.staffUser` (the `staff_users` row) and `req.fieldSessionId`, answers `401 { "error": "Sign in to send reports." }` when signed out, sets `Cache-Control: no-store`, and calls `renewCookie` when `lookup` says `renew`. P2 uses only `requireStaff` and `req.staffUser.staff_user_id`.

### What ends a field sign-in

Sign out on the phone; deactivate; role change; an admin's password reset; a setup or reset link being used; the person changing their own password; "Sign out everywhere"; "End this phone"; 400 days with no use. Turning an account back on does not bring old phones back.

### Employee accounts (P1, `routes/admin/users.js`, `views/admin/users.ejs`)

- `POST /admin/users` with `role=employee` also needs `password` and `password_confirm`. Check with `accounts.passwordProblem(password, confirm, { email, fullName })`. Store `staffAuth.hashPassword(password)`, `totp_enabled: false`, no setup token, `password_changed_at: now`. Audit `staff_created` with `{ role: 'employee' }`. Then redirect to `/admin/users?done=employee`. No setup link page. The password is never emailed, logged or shown again: when the form comes back with an error, the two password boxes are empty (`values` never carries them). After the commit, call `sendAccountEmail` with `kind: 'field_ready'` behind the same check as below; a failed email changes nothing.
- `POST /admin/users/:id/password` (new; admin, `reauth.requireRecentPassword`, `_csrf`): body `password`, `password_confirm`. Only for an active employee. In one transaction: new hash, `password_changed_at`, clear the lockout columns, `accounts.endSessions(id, null, trx)`, audit `staff_password_reset`. Redirect `/admin/users?done=password`.
- `POST /admin/users/:id/setup-link` refuses an employee. Admin, editor and viewer accounts keep the setup-link flow as it is.
- `statusOf` shows an active employee as `Active` (they have no authenticator, which is correct), or `Needs a password` when `password_hash` is still `accounts.NO_PASSWORD` (a viewer who never finished setup and was then made an employee). Add `password_hash` to the page's select for this; it is never sent to the view.
- Changing a role to or from `employee` keeps the password. Changing a role **to** `employee` also clears `setup_token_hash`, `setup_expires_at` and `setup_totp_ciphertext` in the same update, so an old setup link cannot be finished by a field-only account. Moving an employee to an admin-side role needs a setup link before they can use `/login`; the page says so.
- `tools/create-staff-user.js` accepts `employee` and skips the authenticator for it.

### Phones on the Active sessions page (P1, `routes/admin/sessions.js`, `views/admin/sessions.ejs`)

- Each person also lists their field sign-ins: device, signed in, last used. People with only a field sign-in are listed too.
- `POST /admin/sessions/field/:sessionId/end` (new; admin, recent password, `_csrf`): `revokeOne` and the audit row in one transaction, then `/admin/sessions?ended=1`.
- `POST /admin/sessions/:staffUserId/end` now also ends that person's field sign-ins, in one transaction with its `sessions_ended` audit row (`details: { sessions, field_sessions }`).

### Audit actions

All rows go in `staff_audit_events`, in the same transaction as the change.

| Action | Written by | `staff_user_id` | `target_type` / `target_key` | `details` | Label (P1 adds to `LABELS`) |
|---|---|---|---|---|---|
| `sign_in_field` | P1, `fieldSessions.create` | the person | `staff_user` / their id | `{ device }` | Signed in to the field app |
| `field_entry_uploaded` | P2, entries route, once per inserted `field_entries` row (the record and its story row) | `sent_by` | `field_entry` / entry id | `{ record_type, entry_type, project_id, recorded_by }` | Sent a field report |
| `field_entry_photo_uploaded` | P2, photos route, only when a row was inserted | the uploader | `field_entry` / entry id | `{ photo_id, kind }` | Sent a field photo |
| `staff_password_reset` | P1, users route | the admin | `staff_user` / the person's id | `{}` | Reset a field password |
| `field_session_ended` | P1, sessions route | the admin | `staff_user` / the owner's id | `{ field_session_id, device }` | Ended a field sign-in |

The Audit Log filters test the action name (`services/auditLog.js:57-66`): `sign_in_%` is Sign-ins, `field_entry_%` is Field entries, `staff_%` is Staff accounts. `field_session_ended` matches none, so P1 adds it beside `sessions_ended` in the `staff` filter. P1 also adds labels for the three names the Review Queue really writes: `field_entry_approve`, `field_entry_reject`, `field_entry_reopen`. A retried upload inserts nothing and writes no audit row.

## C. Field API

All under `/field`. JSON answers. Signed-out answer everywhere: `401 { "error": "Sign in to send reports." }`. Refused data: `400 { "errors": ["plain sentence", ...] }`. Too large: 413. Not JSON: 415. Both keep the `{ errors }` shape.

| Method and path | Owner | Auth | Answer |
|---|---|---|---|
| `GET /field/login` | P1 | none | The sign-in page; 302 to `/field/` when already signed in |
| `POST /field/login` | P1 | none | Form. See section B |
| `POST /field/logout` | P1 | none | 204. Ends this sign-in and clears the cookie. Safe to repeat. `POST /field/api/logout` stays as a second name for phones on the old app |
| `GET /field/api/me` | P1 | field | `200 { "staff_user_id": 7, "name": "R. Sope", "role": "employee" }`. Always re-sends the cookie |
| `GET /field/api/projects` | P2 | field | List below |
| `GET /field/api/people` | P2 | field | List below |
| `GET /field/api/workers` | P2 | field | List below |
| `POST /field/api/entries` | P2 | field | `201 { "entry_id", "duplicate": false }` or `200 { "entry_id", "duplicate": true }` |
| `PUT /field/api/photos/:photoId` | P2 | field | `201` or `200 { "photo_id", "duplicate" }`; `404` when the report is not on the server yet |

**Projects now need a sign-in.** The list sits beside the names list, and the phone only loads lists after sign-in. A 401 leaves the phone's cached copy in place.

```json
GET /field/api/projects
[{ "project_id": 3, "name": "Farming and Gardens", "kind": "business", "province": "Guadalcanal",
   "pillar": "Job Creation", "pillar_slug": "job-creation", "is_business": true }]

GET /field/api/people      (removed_at is null; ordered by first_name, family_name)
[{ "person_id": "uuid", "person_no": 142, "first_name": "Mary", "family_name": "Tavo", "age_group": "child" }]

GET /field/api/workers     (ordered by full_name)
[{ "worker_id": "uuid", "full_name": "John Pitu" }]
```

`pillar_slug` is `pillars.slug`: today `education`, `basic-needs` or `job-creation`. Admins can add a pillar in Data Tables, so treat any other value as "not education". The existing keys stay so the old app keeps working. The people list carries no consent details.

### `POST /field/api/entries`

JSON, limit raised to `256kb` (200 new people with full-length names and consent lines come to about 90 KB). One body is one record, with everything that belongs to it.

```json
{
  "entry_id": "uuid",
  "record_type": "visit",
  "project_id": 3,
  "entry_date": "2026-12-02",
  "recorded_at": "2026-12-02T03:14:00.000Z",
  "recorded_by": 7,
  "latitude": -9.43, "longitude": 159.95,
  "note": "Drying racks full, 7 workers on site.",
  "extra_note": "",

  "visit_status": "on_track",
  "monthly": { "month": "2026-11", "workers": 7, "hours": 210, "money_in": 4200, "money_out": 3100 },

  "served_mode": "named",
  "people": ["uuid", "uuid"],
  "headcount": 18,
  "activity_kind": "funded",
  "spending_type": "school_supplies",
  "amount": 1850,
  "materials": [{ "material_id": "uuid", "item": "Roofing iron sheets", "quantity": 40, "unit_price": 120 }],
  "wages": [{ "wage_id": "uuid", "worker_id": "uuid", "hours": 16, "amount": 400 }],

  "people_new": [{ "person_id": "uuid", "first_name": "Mary", "family_name": "Tavo", "age_group": "child",
                   "consent_by": "Agnes Tavo (mother)", "consent_at": "2026-12-02" }],
  "workers_new": [{ "worker_id": "uuid", "full_name": "John Pitu" }],

  "story": { "story_id": "uuid", "title": "A roof before the rains", "text": "…", "consent_by": "Agnes Bule" }
}
```

`visit_status` and `monthly` belong to a visit. `served_mode` to `wages` belong to People Served. `people_new`, `workers_new` and `story` can go on either. Fields for the other record type are ignored, never stored.

**Checks, in order.** All problems are collected and sent back together.

1. `entry_id` is a version 4 UUID. If not: 400 at once, `The report has no valid ID. Delete it and record it again.`
2. No `record_type`: hand the body to the existing `checkEntry` and the existing insert (old app), adding only `sent_by` and the `field_entry_uploaded` audit row when a row was inserted. Stop here.
2a. **Already on the server?** If a `field_entries` row with this `entry_id` exists, skip checks 3 to 19, 22 and 23. Run checks 20 and 21 only, insert the `people_new` and `workers_new` rows that pass (ignoring IDs that already exist, `created_by` = the session), and answer `200`, `duplicate: true`. Why: the first answer can be lost on a weak signal. The phone then sends again, perhaps after staff changed the report. A repeat must never come back as a 400, and people the phone is about to mark as sent must really be on the server, or the next report that names them is refused for ever.
3. `record_type` is `visit` or `served`.
4. `project_id` is a real project. The server reads its `kind` and pillar slug.
5. `entry_date` is `YYYY-MM-DD`, in 2020 or later, and no more than 36 hours ahead.
6. `recorded_at` is a time; if not, the server uses now.
7. `latitude` and `longitude` are optional, kept only as a real pair, as today.
8. `note` and `extra_note`: text, cut to 2000 characters.
9. **Visit:** `visit_status` is one of the three values. `note` is required: `Write a short update about the visit.`
10. **Visit, `monthly`:** only when the project's `kind` is `business`, else `Monthly numbers are only for a business.` All five parts are required: `month` as `YYYY-MM` (2020 or later, not after next month), `workers` whole 0 to 10,000, `hours` whole 0 to 1,000,000, `money_in` and `money_out` 0 to 100,000,000 with 2 decimals. Stored as `entry_type` `business_metrics`, `employees`, `hours_worked`, `monthly_revenue`, `monthly_costs`, `business_month`. Without `monthly` the row is `entry_type` `visit`.
11. **Served:** `served_mode` is `named` or `headcount`.
12. **Named:** `people` holds 1 to 200 different UUIDs. Each must be in this body's `people_new` or already in `people` (a row with `removed_at` set still counts as known here). `people_served` is set to the count.
13. **Headcount:** `headcount` is a whole number from 1 to 100,000, stored in `people_served`. `people` is ignored.
14. `activity_kind` is `service` or `funded`.
15. **Service:** `note` is required: `Describe the activity.` No money is stored.
16. **Funded, Education project** (pillar slug `education`): `spending_type` is `school_fees` or `school_supplies`; `amount` is more than 0 and at most 100,000,000. Rows in `materials` and `wages` are ignored. For `school_fees`, `tuition_paid` is set to `amount`.
17. **Funded, any other project:** `note` is required: `Describe what the money did.` At least one row in `materials` or `wages`, at most 30 of each. `spending_type` stays null. `amount` is set by the server to the sum of `quantity × unit_price` plus the sum of wage `amount`, rounded to 2 decimals. An `amount` in the body is ignored. If that sum is more than 100,000,000: `The total is too large. Check the amounts.` (Without this, 30 rows at the row limits overflow `numeric(12,2)`, the insert fails with a 500 and the phone retries for ever.)
18. Each material: `material_id` UUID; `item` 1 to 120 characters; `quantity` more than 0, at most 1,000,000; `unit_price` 0 to 100,000,000. Both are rounded to 2 decimals before anything is added up.
19. Each wage: `wage_id` UUID; `worker_id` in this body's `workers_new` or already in `workers`; `hours` more than 0, at most 10,000; `amount` 0 to 100,000,000.
20. Each `people_new` row (at most 200, the same as `people`, so a first named record made offline always fits in one body): `person_id` UUID; `first_name` 1 to 60; `family_name` 1 to 80; `age_group` `adult` or `child`; `consent_by` 1 to 120, required: `Write who agreed to their name being recorded.`; `consent_at` a date not in the future, else `entry_date`.
21. Each `workers_new` row (at most 30): `worker_id` UUID; `full_name` 1 to 120.
22. `story` is optional. `story_id` is a UUID different from `entry_id`; `title` 1 to 120; `text` 1 to 2000 (`Write the story.`); `consent_by` up to 120, optional.
23. An unknown person or worker ID: `A person on this report is not on the saved list. Open the report and choose them again.` (or `A worker…`), status 400, nothing saved.

**Who recorded it.** The phone stamps each saved report with the staff id that was signed in when it was saved and sends it as `recorded_by`. The server sets `sent_by` from the session, always. It sets `recorded_by` from the stamp when that id is a real `staff_users` row, else from the session.

**One transaction, in this order:**

1. Insert the `field_entries` row with `review_status: 'pending'`, `onConflict('entry_id').ignore()`.
2. If nothing was inserted (two sends raced past check 2a), stop: answer `200`, `duplicate: true`. A repeat never changes the report, even if the body differs. The first copy wins.
3. Insert `people_new` and `workers_new` (`created_by` = the session's staff id), ignoring IDs that already exist. `consent_by` goes to `consent_given_by` and `consent_at` to `consent_given_at`. This must come before step 4: `entry_people.person_id` and `entry_wages.worker_id` are foreign keys.
4. Insert `entry_people`, `entry_materials`, `entry_wages`.
5. If `story` is present: insert a second `field_entries` row (`entry_id` = `story_id`, `entry_type` `story`, `story_title`, `note` = `text`, `parent_entry_id`, same project, date, place, `recorded_by`, `sent_by`, `recorded_at`), ignoring a repeat. With `consent_by`, add the same `media_consent_events` row the Story report writes today (`target_type` `story`, `target_key` = `story_id`).
6. One `field_entry_uploaded` audit row per `field_entries` row inserted.

Any failure rolls all of it back. Then answer `201`.

### `PUT /field/api/photos/:photoId`

As today (JPEG body, 4 MB, re-encoded on the server, 10 per entry across both kinds), plus `kind`:

`?entry_id=<uuid>&kind=photo|receipt&shows_people=0|1&consent_by=&children=0|1&guardian=`

- No `kind` means `photo`. Any other value: `400`.
- `kind=receipt`: `shows_people` is stored false and no consent row is written.
- A repeat of the same `photoId` answers `200` and changes nothing. A new row also writes `field_entry_photo_uploaded`, in the same transaction.

## D. Phone storage (`public/field/store.js`, P3)

IndexedDB `srca-field`, now **version 2**. On upgrade, add only the stores that are missing (`if (!db.objectStoreNames.contains(name))`); never clear `entries` or `photos`. Set `db.onversionchange = () => db.close()` on every open connection, and do not treat `blocked` as an error: the old service worker may still hold the version 1 database for a moment.

| Store | Key | Record |
|---|---|---|
| `entries` | `entry_id` | `{ entry_id, state, error, saved_at, sent_at, staff_user_id, data }`. `state` is `waiting`, `sent` or `fix`. `staff_user_id` is who was signed in at Save (from cached `me`; left out if unknown). `data` is the POST body without `recorded_by`, `people_new` and `workers_new` |
| `photos` | `photo_id`, index `entry_id` | as today, plus `kind` (`photo` or `receipt`; missing means `photo`) |
| `people` (new) | `person_id` | `{ person_id, person_no, first_name, family_name, age_group, consent_by, consent_at, synced, local }`. `person_no` is null until the server has given one. `local: true` and the two consent fields exist only on people added on this phone; people from the server's list have neither and can never be sent as `people_new` |
| `workers` (new) | `worker_id` | `{ worker_id, full_name, synced, local }` |
| `meta` | `key` | `projects` (the list), `me` (`{ staff_user_id, name, role }`), `last_sync`, `last_project_id` |

An entry whose `data` has `entry_type` and no `record_type` is from the old app. Keep it and send it as it is.

**Send order** (one run at a time, under the existing Web Lock, from the page and from the service worker):

1. Waiting reports, oldest first. The body is built **at send time**: `data`, plus `recorded_by` = the entry's `staff_user_id`, plus `people_new` = every person on this report whose `synced` is not true, plus `workers_new` the same way.
   - `201` or `200`: mark the report `sent`, and mark those people and workers `synced`. (Safe on a `200` too: the server saves `people_new` and `workers_new` even for a repeat, check 2a.)
   - `400`: mark it `fix` and keep the server's sentences. Staff can open, change and save it again; it goes back to `waiting`. People it named stay unsynced, so the next report that names them sends them again.
   - `401`: stop. The strip says "Sign in to send".
   - No connection (`fetch` throws): stop and try again later.
   - A server error (500 and up): leave this report `waiting` and go on to the next one. One report the server cannot save must not block every report behind it. The run reports `server: true` so the triggers below try again later.
2. Then photos of sent reports, one at a time, with `kind`. Rules as today.
3. Then, from the page when online: `GET` `me`, `projects`, `people`, `workers` and replace the cached lists. Local people and workers with `synced` not true are kept. A person or worker made on this phone (`local: true`) that is marked `synced` but missing from the server's list is kept and set back to not synced, so the next report that names them sends them again.

**Kept for offline:** the app shell (service worker cache), `projects`, `people`, `workers`, `me`, unsent reports and photos.

**When the phone learns it is signed out** (Sign out pressed, or `me` answers 401): delete synced people, synced workers and `me`. Keep reports, photos, and unsynced people and workers, because they are needed to send what is still waiting.

**Sign-in on open:** if `me` answers 401 and the phone holds no unsent reports, go to `/field/login`. If it holds unsent reports, stay and show "Sign in to send". With no signal, never redirect.

**Sending triggers:** app open, the `online` event, coming back to the app (`visibilitychange`), right after Save, a 60-second timer while something waits, and Background Sync (registered on Save, on open and on `online` while something waits). `views/field/sw.js` asks the browser to retry when the phone is offline or the server had an error. There is no "Send now" button.

**Screens** follow `prototype/field-app/index.html`: sign-in, home with two large choices (Visit a project, Serve people), the two forms, a "Saved" screen, the saved list, the sync strip. Brand tokens from `BRAND_GUIDE.md`, the Sun primary button, system fonts, SVG or words instead of emoji. Not built: "Approved" and "returned by the office" on the phone, the conflict screen, forgot password, upload percentages. The view gets `fieldVersion` and `entryTypes` only; everything else comes from the API. No inline `<script>` in either view: the site's Content-Security-Policy (`services/securityHeaders.js:26`) only runs script files from this site.

**Weight:** the 40 KB `mark-reverse.png` is the largest item today. Use a small SVG under `public/field/` or text instead, and list every shell file in `sw.js`.

## E. Review Queue and public totals (P2)

### Review Queue (`routes/admin/review.js`, `views/admin/review.ejs`)

Only admins reach the Review Queue today (`services/adminNav.js:20`). The route still checks the role itself: names are loaded only when `req.staffUser.role === 'admin'`.

| Record | What the reviewer sees |
|---|---|
| Any | Project, date, heading by `record_type`: "Project visit", "Project visit with monthly numbers", "People served". Rows with no `record_type` keep today's labels. `note`, `extra_note` ("Other notes"), photos, location |
| Any | "Recorded by A". When `sent_by` differs: "Recorded by A · sent from B's sign-in" |
| Visit | Status in words (On track, Needs attention, Complete). Monthly numbers with their month |
| People served, named | Admin: each name with child or adult. Anyone else: the count and the `P-0142` numbers |
| People served, headcount | "About 18 people (headcount)" |
| Funded, Education | "School fees" or "School supplies" and the amount |
| Funded, other | Materials table (item, quantity, price each, line total) with a materials total; wages table (worker, hours, amount) with a wages total; "Total spent" = `amount` |
| Receipt | Photos with `kind = 'receipt'` under their own "Receipt" heading, apart from other photos |
| Story row | As today. It is a separate item with its own Approve and Reject |

Approve, reject and reopen do not change. Label `note` "Update (can show on the public map)" on new records, so a reviewer does not approve a note that names a person.

**Last, and only if everything above works:** `results.spending()` and one line of totals on the Approved tab (named people, people by headcount, the four spending amounts). No public page reads `spending()` and no decision asks for it. Leaving it out is fine; say so in your report.

### Public totals (`services/results.js`)

Approved rows only, as today.

| Function | Change | Returns |
|---|---|---|
| `headline(pillarId)` | changes | Every existing key, same types, plus `peopleNamed` and `peopleHeadcount` |
| `spending(pillarId)` | new, optional (see above) | `{ schoolFees, schoolSupplies, rawMaterials, wages, total }`, numbers in SBD |
| `latestBusinessMetrics`, `businesses`, `mapPlaces`, `stories` | none | unchanged |

Rules:

- `peopleHeadcount` = sum of `people_served` on approved rows with `entry_type = 'people_served'` where `served_mode IS DISTINCT FROM 'named'` (a plain `<> 'named'` would drop every old row, because null is not equal to anything). Old rows have no `served_mode`, so they count exactly as today.
- `peopleNamed` = number of different `person_id` in `entry_people` on approved rows with `served_mode = 'named'`. One person on five records counts once. Scoped to a pillar, it counts people served in that pillar.
- `peopleServed` (existing key) = `peopleNamed + peopleHeadcount`. With only old data it is the same number as today.
- `tuitionPaidUsd` (existing key) = sum of `tuition_paid` on approved rows where `entry_type = 'school_report'` **or** `spending_type = 'school_fees'`, converted as today. Do not simply drop the `school_report` filter: Data Tables lets an admin type `tuition_paid` on a row of any type (`services/dataTables.js:65`), and such a row does not count today, so it must not start counting.
- `spending`: `schoolFees` and `schoolSupplies` = sum of `amount` by `spending_type`; `rawMaterials` = sum of `quantity × unit_price` in `entry_materials`; `wages` = sum of `amount` in `entry_wages`; all joined to approved rows; `total` = the four added.
- `services/accountability.js` and the map are not edited. They sum `people_served`, so they count a named person once per record. See section G.

## F. File ownership

Each file has one owner. Edit only your own files. If you need a change elsewhere, do not make it: write it in your report under `needs_from_integrator`.

**No owner, so no edits:** `views/admin/partials/sidebar.ejs`, `views/admin/partials/topbar.ejs`, `services/securityHeaders.js`, `db/seeds/*`, `tools/reset-staff-access.js`, `tools/export-*.js`. P4 changes the sidebar through `services/adminNav.js` and `public/css/admin.css` only.

**Nobody edits:** `views/admin/cms/builder.ejs`, `public/js/admin-builder.js`, the builder, canvas and editor stylesheets, the classic editor, the Pages list, `views/partials/top.ejs`, `public/css/site.css`, `app.js`, `services/signInAudit.js`, `services/accountability.js`, `services/dataTables.js`, `routes/admin/account.js`, `routes/public/*`, and this page.

| Package | Branch | Files |
|---|---|---|
| **P1 access** | `wf/access` | `db/migrations/20261208_01_employee_role.js`, `db/migrations/20261208_02_field_session_devices.js`, `services/fieldSessions.js`, `services/staffAccounts.js`, `services/auditLog.js`, `routes/field/auth.js` (new), `routes/admin/users.js`, `views/admin/users.ejs`, `views/admin/users-link.ejs`, `routes/admin/sessions.js`, `views/admin/sessions.ejs`, `routes/admin/index.js` (only the employee refusal in `POST /login` and `GET /signin`), `routes/admin/workspaces.js`, `tools/create-staff-user.js`. Only if needed: `services/staffAuth.js`, `services/loginLockout.js`, `routes/admin/accountSetup.js`, `views/admin/account-setup.ejs`. Plus the four hunks in `routes/field/index.js` below |
| **P2 records** | `wf/records` | `db/migrations/20261208_03_field_two_records.js`, `services/fieldEntries.js`, `services/fieldPeople.js` (new), `routes/field/index.js` (all but P1's four hunks), `routes/admin/review.js`, `views/admin/review.ejs`, `services/results.js` |
| **P3 phone** | `wf/phone` | `views/field/app.ejs`, `views/field/login.ejs`, `views/field/sw.js`, `public/field/app.js`, `public/field/store.js`, `public/field/login.js`, `public/field/field.css`, new files under `public/field/` |
| **P4 admin look** | `wf/adminlook` | `services/adminNav.js`, `public/css/admin.css`, `views/admin/index.ejs`, `views/admin/inquiries.ejs`, `views/admin/contacts.ejs`, `views/admin/contact.ejs`, `views/admin/login.ejs` (only the "Get the field app" block) |
| **P5 email** | `wf/email` | `services/email.js`, `routes/admin/inquiries.js`, `views/admin/inquiry-reply.ejs`, `.env.example`, `docs/INTEGRATION.md`, `README.md` |
| **Integrator, after the merges** | | `db/srca.sql` and `docs/ERD.md` (made by `tools/export-sql.js` and `tools/export-erd.js`; run once, after all three migrations are in, never on a package branch), `docs/FIELD_APP.md`, serving `/field/app.apk`, tidying `routes/field/index.js` |

### `routes/field/index.js`: who touches which lines

P1 makes exactly these four changes and nothing else in this file:

| Hunk | Lines at `b8d8873` | Change |
|---|---|---|
| H1 | 12–13 (`rateLimit` and `fieldSessions` requires) | Replace with one line: `const { router: authRouter, requireStaff } = require('./auth');` |
| H2 | 26–41 (the comment and `requireStaff`) | Delete |
| H3 | 57–104 (sign-in page, `POST /field/login`, `POST /field/api/logout`) | Replace with the block below |
| H4 | 155–158 (the comment and `GET /field/api/me`; leave the blank line 154) | Delete |

```js
// Sign-in, sign-out and "who am I" live in routes/field/auth.js.
router.use('/field', (req, res, next) => { res.locals.fieldVersion = FIELD_VERSION; next(); });
router.use(authRouter);
```

**The mount has no path.** So every route in `routes/field/auth.js` is written with its full address: `router.get('/field/login', …)`, `router.post('/field/login', loginLimit, …)`, `router.post('/field/logout', …)`, `router.post('/field/api/logout', …)`, `router.get('/field/api/me', requireStaff, …)`. `auth.js` brings in `express-rate-limit` and `services/fieldSessions` itself and does not require `./index` (that would be a require loop). It reads the version from `res.locals.fieldVersion`, which the line above sets. After P1's four hunks, `routes/field/index.js` no longer mentions `fieldSessions` or `rateLimit` anywhere (checked: every use at `b8d8873` is on lines 12–13, 33, 59–99).

P2 rules for the same file:

- Do not change lines 11–14, 25–42, 56–105 or 153–159.
- Keep the names `requireStaff`, `req.staffUser`, `FIELD_VERSION` and `SW_SOURCE` (P1's block and the two routes above it read them). Do not use `fieldSessions` or `rateLimit` in this file.
- Line 11 stays as it is. Bring new names in with a second require placed after line 16 (for example `const records = require('../../services/fieldEntries');`). The integrator folds the two requires together after the merge.
- Put new routes (`people`, `workers`) after the photos route, above the error handler. Edit the projects route inside lines 140–152.
- Lines 21–23: build the version hash from every file in `public/field` (sorted by name, **skipping `*.apk`**) plus `views/field/app.ejs`, `views/field/login.ejs` and `views/field/sw.js`, so a new phone file needs no edit here.
- On your branch the old sign-in is still in the file. To test, make a session by hand (below). After the merge your routes run behind P1's `requireStaff` with no change.

If a conflict still shows in those four ranges, the integrator keeps P1's side.

### Testing without the other packages

A field session by hand, for P2 and P3 on a throwaway database (the old tables are enough):

```sql
INSERT INTO staff_users (email, full_name, password_hash, role)
  VALUES ('test@example.org', 'Test Person', 'not-set', 'admin') RETURNING staff_user_id;
INSERT INTO field_sessions (token_hash, staff_user_id, expires_at)
  VALUES (encode(sha256('test-token'::bytea), 'hex'), <that staff_user_id>, now() + interval '1 day');
```

Then send `Cookie: srca.field=test-token`. P3's branch has the old server: test the shell, page weight and the storage upgrade against it, and test sending against a small stand-in for section C kept outside the repo. Say so in your report.

### Email helper (P5 writes, P1 calls)

P5 keeps `sendInquiryEmails`, `sendOwnerNotice` and `deliver({ to, subject, text })` working with the same arguments, and adds:

```js
// Never throws. Never contains a password. Resolves to { sent: true } only when SES accepted it.
sendAccountEmail({ to, fullName, kind, link })   // => Promise<{ sent: boolean }>
```

- `kind: 'setup_link'`: `link` is the one-time address from `accounts.setupUrl`. The text says it works once and for how long.
- `kind: 'field_ready'`: no `link` needed. The text says the field account is ready, gives the field app address (`<site>/field/`, built from `PUBLIC_BASE_URL` or `SITE_URL`), and says an SR&C admin will give them the password.
- From and Reply-To are `info@solomonrise.org` (`EMAIL_FROM`, `EMAIL_REPLY_TO`).

P1 calls it behind a check, so P1's branch works without P5:

```js
const email = require('../../services/email');
const mail = typeof email.sendAccountEmail === 'function'
  ? await email.sendAccountEmail({ to: person.email, fullName: person.full_name, kind: 'setup_link', link })
  : { sent: false };
```

`views/admin/users-link.ejs` gets `emailed` and `emailOff` (each true or false) and says one of three things: "We also emailed this link to …", "Email is not switched on. Copy the link and send it yourself." when email is off, or "The email was not sent. Copy the link and send it yourself." when email is on and the message was refused or failed. The on-screen link always stays.

### Sign-in page block (P4)

Under the form in `views/admin/login.ejs`, plain HTML, no script. The two targets are fixed:

- "Download the Android app" → `/field/app.apk` (served by the integrator later)
- "Open the field app" → `/field/`

Heading "Field staff". One line: "Recording visits on a phone? Get the field app. It works without signal."

## G. Open risks

1. Two phones that add the same person offline make two `people` rows; the unique count is then one too high. No merge tool this round.
2. The accountability page and the map count a named person once per record; the home and pillar pages count them once overall.
3. "Students enrolled" stops moving: the new app has no school report. Needs a product decision.
4. School fees now add to "Tuition paid (US dollars)". Confirm fees and tuition mean the same thing to SR&C.
5. `recorded_by` comes from the phone, so a signed-in person could name someone else; `sent_by` and the audit row always show the real sign-in.
6. Field sign-in is password only on a sign-in that lasts 400 days. A lost phone is safe only once an admin ends it.
7. Names of people served sit in the phone's storage until sign-out. A phone with no screen lock shows them.
8. The people list is sent whole on every refresh. Fine for hundreds of names; it needs paging past a few thousand.
9. Projects now need a sign-in. A phone that never signed in has no project list; it is sent to sign in first.
10. For a moment after deploy the code runs before the migrations. Field and public pages that read new columns can fail until the hook finishes.
11. `/field/app.apk` is linked before it exists. Until the integrator serves it, the link is a 404.
12. On iPhone nothing sends while the app is closed, and reports saved in a Safari tab (not the installed app) can be cleared after 7 days. Not tested on a device.
13. Chrome caps cookies at 400 days. A phone not opened online for 400 days must sign in again.
14. Spending totals exist in `results.spending()` and on the Review Queue only. No public page shows them yet.
15. Email reaches only verified addresses until AWS approves SES production access.
16. Both P1 and P2 edit `routes/field/index.js`. The line rules above should merge cleanly; if not, the fix is by hand.
17. There are no automated tests. After the last merge, repeat the 10-reports-offline test and the page builder check by hand.
18. The public business page labels each monthly row by the month of `entry_date` (`views/public/business.ejs:80`), not `business_month`. A visit on 2 December that carries November's numbers shows as December. The old Business report had the same habit. Two approved visits with numbers for one month show as two rows.
19. `note` on a People Served record can reach the public map once approved. Staff may write a name in it. The Review Queue label is the only guard.
20. (Closed on 3 Dec for the account that recorded or sent the report: see section H, "Two versions".) If the answer to a send is lost, staff change the report, and a different account's sign-in sends it again, the server keeps the first copy and the phone shows the changed one as sent.
21. A photo or receipt is only accepted from the account that sent or recorded the report, and only while it waits for review. On a shared phone, photos still waiting when the next person signs in are refused (400) and show as "Photo not sent".
22. Phones signed in before this release (72-hour sign-ins made with a code) are renewed to 400 days on their next use if the account is an admin. Editor and viewer field sign-ins stop working at once.
23. For a moment after deploy the home page and pillar pages can fail, not only the field app: `results.headline()` reads `served_mode` and `entry_people`.

## H. 3 Dec 2026: layout, place in words, two versions

Asked for in the team's review of Kyle's prototype. Migrations `20261210_01_field_a_place_text.js` and `20261210_01_field_b_corrections.js`. No IndexedDB version change: the database stays at version 2.

### Screens

- **Top bar** stays in view while the page scrolls. The logo is on the left. On the right, a dot and a word: `Online` or `Offline`. Offline means `!navigator.onLine`, or the last send could not reach the server. It is updated on the `online` and `offline` events and after every send. The person's name moved to Home, beside Sign out.
- **Bottom tabs**, fixed: Home (`#/`), To send (`#/send`), My entries (`#/entries`; `#/saved` still works).
  - To send lists every report the phone has not finished sending: waiting, needs a fix, two versions, a correction waiting, and sent reports whose photos are waiting or were refused. Each row has its state and one line saying why. The tab shows the count.
  - My entries lists reports the office has (state `sent`), newest first. They leave the phone after 30 days, as before.
- **Which project?** is one list from A to Z with no pillar headings. Above 12 projects a search box filters it. The pillar still decides which questions follow.
- **How is the project going?** is three buttons in one row at 360 px: On track (Sun), Needs attention (red), Complete (Island teal, the palette's green). The colour never changes; the chosen one gets a dark ring and a tick.

### Place in words

When the phone cannot read its location (no GPS, permission refused, no fix in 30 seconds) the form shows one line, "Your location could not be read. Write where you are.", and a box: "Where are you? (village, street or building)".

- Sent as `place_text` in the entries body. Optional. The server trims it and cuts it to 200 characters. A body without it (an older app) is accepted as before.
- Stored in `field_entries.place_text` (`varchar(200)`, null). Not copied to a story row.
- Shown in the Review Queue beside the location ("Place: …"). No public page reads it.

### Two versions

A report the office already has is never overwritten from the phone. The phone holds a changed copy when:

1. the answer to a send was lost and staff changed the report before it went again, or
2. staff saved a change while the report was on its way, or after it was sent with the form still open.

In each case the phone sends the report again. The server finds it already has that `entry_id` and answers as before, with one more key:

```json
200 { "entry_id": "uuid", "duplicate": true, "office": { …the report as the office has it… } }
```

`office` has the shape of the entries body: `record_type`, `project_id`, `entry_date`, `note`, `extra_note`, `place_text`, `latitude`, `longitude`, `visit_status`, `monthly`, `served_mode`, `people` (IDs), `headcount`, `activity_kind`, `spending_type`, `amount`, `materials`, `wages`, `story`. It is sent only to the account in `recorded_by` or `sent_by`, and only for a record with a `record_type`. Anyone else gets the plain answer, and their phone marks the report sent, as before.

The phone compares its copy with `office` (`FieldStore.diff`):

- Same: the report is marked `sent`. A plain retry never shows the screen.
- Different: the report's state becomes `conflict` and it keeps `office`. It shows as "Two versions" in To send. It is not counted as sent.

**The screen** (`#/choose/<entry_id>`) lists each item that differs with two buttons, "On this phone" and "At the office", each showing its value. "Keep all mine" and "Keep all the office's" fill every choice. Save needs a choice for every item.

Items staff can choose between, and what the server accepts in a correction:

| Key | Applies to | Written to |
|---|---|---|
| `entry_date` | any record | `entry_date` |
| `visit_status` | a visit | `visit_status` |
| `note` | any record; cannot be emptied where a note is required | `note` |
| `extra_note` | any record | `extra_note` |
| `headcount` | People Served by headcount | `people_served` |
| `amount` | People Served, Education (school fees or supplies) | `amount`, and `tuition_paid` for school fees |
| `monthly` | a visit whose office copy already has monthly numbers; all five parts | `business_month`, `employees`, `hours_worked`, `monthly_revenue`, `monthly_costs` |
| `location` | any record; `{ latitude, longitude }` or `null` to remove | `latitude`, `longitude` |
| `place_text` | any record | `place_text` |

Parts that are not on the list (the project, the people named, the materials and wages rows, whether there are monthly numbers, the story) cannot be changed from the phone. If they differ, the screen says which, keeps the office's version of them, and tells staff to tell the office.

**After Save** the phone's copy becomes the office's copy with the items kept from the phone laid over it.

- Nothing kept from the phone: the report is marked `sent`.
- Otherwise its state becomes `correction` and it holds `{ correction_id, fields }`. It is sent with the next send, before photos.

### `POST /field/api/entries/:entryId/corrections`

Field sign-in. JSON, 32 KB at most.

```json
{ "correction_id": "uuid made on the phone", "fields": { "note": "…", "headcount": 20 } }
```

| Case | Answer | The phone then |
|---|---|---|
| Saved | `201 { correction_id, duplicate: false }` | marks the report `sent` |
| Same `correction_id` again | `200 { correction_id, duplicate: true }`, nothing added | marks the report `sent` |
| The office does not have the report | `404` | sets the report back to `waiting` and sends all of it |
| Not this account's report; an unknown key; a key that does not fit the record; a value outside the rules of section C; no keys; five corrections already waiting on the report | `400 { errors }` | marks the report "Needs a fix" with the sentences |
| Signed out | `401` | stops and asks for sign-in |

A saved correction writes one audit row, `field_entry_correction_uploaded`, with the keys but not their values.

### Table `field_entry_corrections`

Rows are added by the field API and decided once in the Review Queue. The app never edits `fields` and never deletes a row. Row level security is on, like the other field tables.

| Column | Type | Rule |
|---|---|---|
| `correction_id` | `uuid` | Primary key, made on the phone |
| `entry_id` | `uuid` | `NOT NULL`, FK `field_entries` `ON DELETE CASCADE`. Indexed |
| `sent_by` | `integer` | `NOT NULL`, FK `staff_users` |
| `fields` | `jsonb` | `NOT NULL`. The cleaned items |
| `status` | `text` | `pending`, `accepted` or `dismissed`. Default `pending`. Indexed |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `decided_by` | `integer` | FK `staff_users`. Null until decided |
| `decided_at` | `timestamptz` | Null until decided |

### Review Queue

A waiting correction is shown inside its report: who sent it and when, then a table of item, "Report now" and "Change to". A report with a waiting correction is always listed, first, on the tab of its own status, and each tab says how many corrections wait on it ("Approved · 1 correction").

- `POST /admin/review/corrections/:correctionId/accept` (editor or admin, `_csrf`): checks the correction against the report as it is now, writes the items, marks the correction `accepted` with `decided_by` and `decided_at`, and writes `field_entry_correction_accept` with `{ correction_id, before, after }`. All in one transaction. The report keeps its review status, so accepting a correction to an approved report changes public numbers at once.
- `POST /admin/review/corrections/:correctionId/dismiss`: marks it `dismissed`, writes `field_entry_correction_dismiss`. The report is not touched.
- A correction is decided once. A second press answers "That correction was already decided."
- If the report changed so the correction no longer fits (for example the office switched it from headcount to named people), Accept changes nothing and says so. Dismiss it.

### Not built

- The phone is not told whether the office accepted or dismissed a correction. It shows the report as sent with the choice staff made.
- Opening a sent report on the phone to edit it on purpose. The screen appears only in the two cases above.
- Choosing between versions of the people named, the spending rows or the story.
- A correction to a report saved by the old app (no `record_type`).

### Checked

`node tools/field-v2-check.js` covers `place_text`, the `office` answer, every refusal, Accept, Dismiss, the audit rows and the Review Queue page. The phone's own `store.js` was run under node (a stand-in IndexedDB, the real local server): five record shapes each sent twice after a lost answer are marked sent with no screen; a changed report becomes two versions; the choice is sent as one correction even when its answer is lost. The screens were checked in a browser at 360 by 740. The service worker was not run there, and no phone was used.

## I. Business record (Kyle's note 4)

Kyle saw that a business cost could only be entered under People Served ("Money spent"), so it counted as serving people. Anything about running a business is now its own record. The two-record design was Megan's decision; this section is built on a branch and is not merged until she agrees.

Migration `20261211_02_field_business_record.js` only widens `field_entries_record_type_check` to `visit`, `served`, `business`. No column, table or existing row changes. `down()` refuses while any row has `record_type = 'business'`, with a message saying how many.

### What staff record

| Record | Asks for | Offered |
|---|---|---|
| Project Visit | status, update, photos, location, story | any project |
| People Served | named people or a headcount; a service, or on an Education project school fees or school supplies and an amount | any project; "Money spent" only on Education |
| Business | monthly numbers (optional), materials and other costs (item, quantity, price each), wages (worker, hours, paid), receipt photo, photos, other notes, location | only projects whose `kind` is `business`. The Home choice shows only when the phone's project list has one, and its project list holds businesses only |

A Business record has no public update and no story. Its words go in `extra_note` (office only), because the map shows the newest approved `note` of a place and cost lines can name workers.

### `POST /field/api/entries` with `record_type: "business"`

Same body as section C, same order of checks, same transaction, same `field_entry_uploaded` audit row (`details.record_type` = `business`), same answers (201, or 200 `duplicate: true` with `office`).

- `project_id` must be a business, else `A business record is only for a business project.`
- `monthly` is optional and checked exactly like check 10. With it the row is `entry_type` `business_metrics`, so `latestBusinessMetrics()`, the business pages and the map read it with no change. Without it the row is `entry_type` `visit` and feeds no public figure.
- `materials` and `wages` are checked like checks 17 to 19 (30 rows each). `amount` is the server's sum of the rows; without rows it stays null. The 100,000,000 total limit holds.
- At least one of `monthly` or a cost row: `Add the monthly numbers or at least one cost.`
- `note` is never stored (always null). `visit_status`, `served_mode`, `people`, `headcount`, `activity_kind`, `spending_type` and `story` are not stored on a business row (`story` is accepted and saved as its own row as in section C, but the app does not offer it).
- `workers_new` work as in section C, including on a repeat (check 2a).

| What staff saved | `record_type` | `entry_type` | Columns |
|---|---|---|---|
| Business with monthly numbers | `business` | `business_metrics` | `business_month`, `employees`, `hours_worked`, `monthly_revenue`, `monthly_costs`, and `amount` when it has rows |
| Business with costs only | `business` | `visit` | `amount`, rows in `entry_materials` and `entry_wages` |

### People Served and Project Visit change

- People Served, `activity_kind: "funded"` on a project that is not Education: 400 `On this project, People Served can only record a service. Record wages, materials and other costs on a Business record.` on a business, and only the first sentence on any other project, which has no Business record (check 17 is gone). Education is unchanged. `materials` and `wages` sent with a service or an Education record are ignored, as before. So a People Served record can no longer carry wages or materials.
- Project Visit: the app no longer asks for monthly numbers. The server still accepts `monthly` on a visit (check 10), because a phone still on the earlier app may hold such a report; refusing it would leave it stuck as "Needs a fix" with no way to fix it on that app. A visit saved with monthly numbers that is opened again on the new app still shows them.

### Old phones and old rows

- A phone on the earlier app sends exactly what it sent before: old-app reports, visits (with or without monthly numbers) and People Served. All are still accepted, except a People Served "Money spent" with materials or wages on a non-Education project, which is refused with the sentence above. That phone shows it as "Needs a fix"; after the app updates, staff record the money again on a Business record.
- Rows already saved as People Served with materials or wages are not changed. They keep `record_type` `served` and count exactly as before (their headcount in people served, their rows in `spending()`). In the Review Queue they still read "People served" with the "Raw material" and wages tables and "Total spent". Their `office` copy still lists the rows.

### Review Queue

Heading "Business". Figures: the monthly numbers with their month (as for a visit with monthly numbers) and "Total spent (SBD)" when it has rows. The materials table is headed "Item" and "Materials and other costs"; wages and receipts as before. Approve, reject, reopen do not change.

### Corrections (section H)

On a Business record staff can correct `entry_date`, `extra_note`, `place_text`, `location`, and `monthly` when the office copy already has monthly numbers. `note`, `visit_status`, `headcount` and `amount` do not fit a business record and are refused. The rows, the project and whether there are monthly numbers are "other parts", as for People Served. `office` for a business row carries `monthly` (if any), `materials`, `wages` and `amount` (if any). `FieldStore.diff` compares them.

### Public figures

- `results.people()` also skips `record_type = 'business'`, so the people-served headcount and named count can never include one, even if a row is edited by hand in Data Tables.
- A business row never has `people_served`, so Accountability and the map (which sum it) do not move either.
- What an approved Business record does move: with monthly numbers, people employed, the number of businesses, the business page and its monthly bars, money in and out, the map's workers figure and Give page business gaps (real projects only), exactly as a visit with monthly numbers did before. Any approved Business record also adds to "reports approved" and can move the "as of" date and the map's last report date. Its rows add to `spending()` (staff Impact and Reports pages and the Review Queue totals line), as the same rows on People Served did before.
- On the seeded database every public figure (home, pillars, Accountability, Give, business pages, map) is the same before and after this change.

### Not done

- `db/srca.sql` and `docs/ERD.md` still show the two-value check; the integrator regenerates them.
- A Basic Needs project can no longer record money spent (for example roofing iron given to families). Kyle's note asks for wages and materials to leave People Served; if that spending should be kept for non-business projects, it needs a decision.
- `services/projectAdmin.js` sums headcount for the admin project list without the business guard (a business row has no headcount, so the number is the same).
