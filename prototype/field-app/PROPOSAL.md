# Field app: two records (proposal)

Prepared by Kyle, 2 Dec 2026. The clickable prototype is `index.html` in this folder.

## Summary

Field staff only do two things: **visit a project** and **serve people**. We simplify the phone app to two records, derive everything else from the project, and capture spending as line items. The result is a shorter form for staff, cleaner data for the dashboard, and a properly normalized database (good for IS 402).

## Record 1: Project Visit

| Field | Notes |
|---|---|
| Project | Required. Pillar comes from the project. |
| Date | Defaults to today. |
| Status | One tap: On track / Needs attention / Complete. Gives the admin site something to filter on. |
| Progress note | Short written update on the project. |
| Note | Free text for anything else. |
| Photo | Optional. Consent is asked if a person is in it. |
| GPS | Optional. Works offline. |

## Record 2: People Served

| Field | Notes |
|---|---|
| Project | Required. Decides which spending options appear. |
| Date | Defaults to today. |
| Who was served | **Named people** picked from a saved list (or add a new person), **or a headcount** for big groups. One or the other per activity. |
| Activity type | **Service** (no money) or **Funded**. |
| Photo, GPS, Note | Optional on both records. |

**Service (no money):** description of the activity (building a watershed, teaching a class, etc.).

**Funded:** the options depend on the project's pillar.
- **Education project:** spending type (School fees or School supplies) and a **dollar amount**.
- **Basic Human Needs project:** a description, plus **Raw materials** (repeating rows: item, quantity, price) and/or **Wages** (repeating rows: worker, hours, amount). Totals are calculated automatically.
- Optional **receipt photo** on any funded activity (audit trail).

## Rules we agreed

1. **People served are never workers.** Wages go to workers who are paid to serve someone else. Education has no wages, only people served.
2. **The logged-in user is the person who rendered the service and disbursed the funds.** No separate "who disbursed" field: `recorded_by` already holds it.
3. **Pillar is never asked.** It comes from the project, which also decides which spending options show.
4. **Two saved lists:** People served, and Workers. Picking from a list prevents duplicates ("Mary" / "Mary T.") that would inflate counts. The app warns, but does not block, if one person is on both lists.
5. **Headcount-only records** show on the dashboard as "people reached (estimated)", separate from unique named people.

## Protecting names (recommendation)

- Collect the minimum: first name, family or village name, child or adult. No phone or address. Each person gets an ID (e.g. P-0142).
- Consent for being recorded is asked **once per person** when they are added (a parent or guardian for a child). Photo consent stays separate and per photo.
- Names are visible to Admins only. Viewers see IDs. The public site gets counts only, and small groups are rolled into larger totals.
- The saved list lives on the phone: require sign-in or app lock, cache only the staff member's own projects, allow remote sign-out.
- Admins can remove a person on request.

## Dashboard changes

Spending categories become: **School fees, School supplies, Raw materials, Wages.** People served = unique named people, plus headcounts shown separately. Only approved entries count, as before.

## Database impact (needs Megan and Jordan)

The real `field_entries` table is one flat row per entry. This design adds child tables:

| Table | Purpose |
|---|---|
| `people` | Registry of people served (id, name, village, age group, consent given by/at) |
| `workers` | Registry of paid workers |
| `entry_people` | Which people were served in an entry |
| `entry_materials` | Item, quantity, unit price per funded entry |
| `entry_wages` | Worker, hours, amount per funded entry |
| `entry_photos` | Photos with consent, receipts |

`field_entries` gains: record type (visit or people served), visit status, activity kind (service or funded), spending type, amount, headcount, description.

Touches: offline sync (each child row needs its own ID so nothing is duplicated), the review queue (reviewer sees line items), and the public results calculation.

## Open decisions

1. **Job Creation / business reports: decided, Option B.** An optional "Monthly numbers" section on a Project Visit when the project is a business (month, workers, hours, money in, money out). The home screen reminds staff which businesses still owe the month's numbers. (Option A, a separate third record, was not chosen.)
2. **Stories.** Our current model has a Story type. Under two records, a story could be a note plus photo on a visit or a service, with storyteller consent. Needs a decision.
3. **School reports** (students enrolled, tuition) are replaced by funded education plus people served. Confirm we no longer need "students enrolled".
4. **Timing.** Due Thu Dec 3, 11:59 PM. Decide today whether to change the real schema. If there is no time, keep the prototype as the design and map it onto the existing tables.
