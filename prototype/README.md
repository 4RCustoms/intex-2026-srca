# Prototypes for the next round

Two clickable prototypes by Kyle (2 Dec 2026), for Jordan to build from. They show changes to the admin site and the field app that are **not built yet**. Each is one HTML file with fake data. Nothing in them talks to the server.

| Folder | What it is |
|---|---|
| `prototype/admin/` | The earlier admin prototype (already in the repo). Left as it was. |
| `prototype/admin-v2/` | Admin site, reorganised by job. Open `index.html`. Use "Preview as" to see what Viewer, Editor and Admin can do. |
| `prototype/field-app/` | Field app rebuilt around two records. Open `index.html`. Narrow the window or use a phone-size view. The "Demo tools" menu on Home runs the conflict screen and the 10-entries-offline test. |
| `prototype/field-app/PROPOSAL.md` | The field app design in words, with the database changes it needs. |

To open one, double-click `index.html`. The install and offline cache only work when the files are served over http(s).

## What the prototypes change in what is already built

Compare with `docs/FIELD_APP.md` and the admin routes before you build.

| Change | Built today | In the prototype |
|---|---|---|
| Field app records | Five report types (visit, people served, business, school, story) | Two records: Project Visit and People Served. Business numbers become an optional section on a visit to a business. Spending is lines on a People Served record. See `PROPOSAL.md`. |
| People served | A number | Named people from a saved list (add new, with consent once per person), or a headcount |
| Spending | Not recorded | School fees or supplies with an amount (Education projects). Materials (item, quantity, price) and wages (worker, hours, amount) for other projects. Receipt photo. |
| Workers | None | Separate saved list. A worker is never counted as a person served. |
| Field sign-in | Any active staff account | Employee and Admin accounts only. Editors and viewers cannot sign in. |
| New `employee` role | `admin`, `editor`, `viewer` | Add `employee`. Employees cannot sign in to the admin site. Admins can use both. |
| Reset password | `POST /admin/users/:id/setup-link` | A "Reset password" button on each row of Accounts that emails a link. Probably reuse the setup link. |
| Conflict screen | Not built (`docs/FIELD_APP.md`, "Not built yet") | Pick mine or theirs for each field that differs. The other version stays in the entry history. |
| Photo consent | "Shows people" question | Faces question on every photo, and a consent button that blocks Save until confirmed |
| Story media | Not checked | Search box and dropdown to add photos and videos to a story |
| Impact page | Not checked | Totals calculated from approved entries only, with spending by category |

## Rules Kyle and the team agreed

- People served are never workers. Wages go to workers who serve someone else.
- The signed-in user is the person who served and paid. There is no separate "who paid" field.
- The pillar comes from the project, never from the staff member.
- Names of people served are admin-only and never go on the public site.
- Names get consent once, when the person is added to the list.

## What this asks of teammates

Building these touches folders other people own. Talk to the owner first.

| Change | Folder | Who to ask |
|---|---|---|
| `employee` role, new tables, moved fields | `db/` (everyone runs `npm run migrate` afterwards) | Jordan, with Megan and Brook told |
| Block employees from admin routes, Reset password button, role column | `routes/admin`, `views/admin` (Accounts) | Megan (Staff Accounts and Audit Log) |
| Review Queue shows people, line items and photo consent | `routes/admin/review.js`, `views/admin/review.ejs` | Megan |
| Field screens, sync of people and line items, conflict screen | `routes/field`, `views/field`, `public/field` | Jordan |
| Totals from approved entries, spending by category | `services/results.js` | Whoever owns the public results |

## Needs a decision before building

1. **Schema change for the two-record field app.** It adds `people`, `workers`, `entry_people`, `entry_materials`, `entry_wages` and moves several fields. It touches sync, the Review Queue and `services/results.js`. Needs Megan and Jordan. The smaller fallback: keep today's report types, add the `employee` role, the conflict screen and the photo consent button.
2. **Stories.** The two-record design has no Story type. Options: a note and photo on a visit or a service, with the storyteller's consent.
3. **School reports** (students enrolled) are replaced by funded education plus people served. Confirm we no longer need "students enrolled".
4. **Sign-in.** The prototype sign-in is email and password only. Keep the real one (email, password, authenticator code, 72-hour field session).

## Suggested build order

1. Migration: `employee` role, and block it in `requireRole` for admin routes.
2. Field sign-in: allow employee and admin only.
3. Reset password button on Accounts.
4. Conflict screen (`PUT` on a sent report, both versions kept).
5. Photo consent button on every photo.
6. Story media search and dropdown.
7. If approved: two-record schema, then the field app screens, then the Review Queue and results.

## Not real in the prototypes

- Reset emails, sync, upload progress and GPS are simulated.
- Demo accounts use the password `field123`. They are fake and exist only in `prototype/field-app/index.html`.
- Icons are emoji placeholders. The real screens follow `BRAND_GUIDE.md`.
- The field app prototype saves to the browser's local storage. The real app uses IndexedDB (`public/field/store.js`).
