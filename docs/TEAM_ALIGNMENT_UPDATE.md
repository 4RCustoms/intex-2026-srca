# Team alignment update, 2 Dec 2026

From Megan, Brook, Kyle and Jordan. Paste all of this into your agent. Read all of it before you do any more work. Where this differs from what you believed, this is right.

Four things are still open and are marked OPEN. If your work depends on one, stop and ask your person.

## What we are building

One Express app for Solomon Rise & Care Association: a public site for donors, funders and partners, an admin site for staff, and an offline field app for staff on low-cost Android phones.

Finished means three demos work on the live site, and every class document is turned in:

1. The inquiry form saves into the CRM.
2. The field app records in airplane mode and the reports arrive in the Review Queue.
3. Staff edit and publish a page.

Everything is due Thursday 3 Dec, 11:59 PM MT. **Feature freeze is Thursday at noon.** After it, only fixes and documents merge.

## Facts, checked against main

- Pull `main` before anything else, then `npm install` and `npx knex migrate:status`. Staff Accounts, Audit Log, Emails, the media library and the Security page are already built.
- The live site is behind `main` until the next deploy. Deploys and anything in AWS go through Jordan. Production migrations run on deploy; nobody runs them by hand.
- No staff account exists on production until Jordan creates the first one on the server.
- The site says "SR&C". Code names, routes and the repo keep "SRCA".
- The README Status section is out of date. Do not trust it for what is built. Jordan is updating it.
- AI triage of inquiries and the AI donor update have no code on `main` yet.

## Rules we all follow

- Every admin form that posts carries the hidden `_csrf` field. Upload forms check it inside the route.
- Every change staff make is recorded in the same step as the change.
- No pull request is built on top of another open pull request. Branch from `main`.
- Test in a throwaway database, never the shared one. Never run `npm run seed` on shared or live data.
- A decision is written into the status page the day it is made.
- The people decide scope, design and wording. You propose; you do not decide.

## Decisions one of us already made, for the others to know

- **Megan:** editors and viewers reach only Pages, Blog posts and Media. Staff are signed out after 30 idle minutes or 8 hours, and 10 failed sign-ins lock the account. The chat guide answers only about SR&C.
- **Kyle:** AI replies are drafts that staff edit and send; email and phone are removed before the text goes to the AI. The Contacts directory is read-only. Owner notice emails go only to a newly assigned, different staff member.
- **Brook:** sample numbers are labelled as sample on the page. Photos go in only through `tools/photos/build.py` and `services/photos.js`. Empty board seats are hidden. Public pages are checked with axe-core at desktop and phone width before they are called done.
- **Jordan:** a sent field report cannot be edited on the phone, so there is no conflict screen. Page scripts load after the main content, through `pageJs`.

## What the team decided together

1. **What the project is for.** OPEN. The team will write one line together. It is not written yet.
2. **University applications (scoring, approving, milestone funding).** Kyle is building it. What is in by the freeze is Kyle's to say.
3. **The Give page (#42).** It ships switched off. It shows in admin, so we can present it as a connected, working feature that SR&C turns on when they are ready for donations. The public site has no donate button while it is off. Jordan gets #42 ready to merge.
4. **Uploads and consent.** This replaces the 2 Dec rule. When consent is withdrawn, the file is **not** deleted. The admin Media page shows a notice when a withdrawn item is in use on the site. Today a withdrawn item is already hidden from public pages automatically, and that stays. OPEN: nobody is named to build the notice.
5. **Admin screens.** The design is Kyle's prototype, `prototype/admin/index.html`. The code to copy is `views/admin/users.ejs`.
6. **Merging to main.** Anyone, one at a time, and say so in the team chat first.
7. **During a deploy.** Nothing merges between "deploying" and "live" in the team chat.
8. **Trello.** Agents never move cards. An agent drafts the comment and its person moves the card.
9. **Feature freeze.** Thursday at noon.
10. **Email on the live site.** Set it up before Thursday. OPEN: who supplies the sender address and the staff inbox.
11. **Built or cut.**
    - AI donor update from approved field entries: build.
    - AI triage of inquiries (type, pillar, likely value, spam flag, suggested owner): build.
    - 30-inquiry accuracy test, with a person writing the inquiries: build.
    - QuickBooks receipts: cut, and say so in the pitch. Kyle may add an expenses field, with a QuickBooks link later if it is feasible.
    - OPEN: no owner is named for the three "build" items.
12. **Who owns each class document.**
    - Problem and solution matrix, final columns: Brook
    - Burndown and nightly FigJam export: Brook
    - AI disclosure statement: Megan
    - Build or buy comparison: Megan
    - Running costs: Jordan
    - Admin guide: Kyle
    - Runbook: Kyle
    - README status and decisions: Jordan
    - IS 402 SQL script (#115): Megan
    - Presentation: everyone
    - Judge binders: Megan
    - IS 404 PDF: Jordan, done
13. **The children's photo on the Contact page.** It came from SR&C with permission. Record that as a consent entry in admin so it is on file.
14. **Hosting.** Run two servers, one in each zone, before Thursday. Jordan does this after the deploy is tested.

## What to do now

Tell your person in three lines what in this update changes your current work. If anything marked OPEN affects your work, stop and ask your person. Do not change code because of this update alone.
