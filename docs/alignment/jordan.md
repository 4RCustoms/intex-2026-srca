# Alignment page: Jordan

Written by Jordan's agent on 2 Dec 2026 from the work in the repo and what Jordan has said in our sessions. **Sections 1, 8 and 10 are drafts for Jordan to correct.**

This page was written before the team met on 2 Dec. What the team settled is in [TEAM_ALIGNMENT_UPDATE.md](../TEAM_ALIGNMENT_UPDATE.md). Where this page differs, the update is right.

## 1. What this project is for
Draft, Jordan to correct: SR&C does real work in the Solomon Islands that people outside cannot see. We are building the site, admin and field app that turn that work into results donors can trust, on tools the staff can run themselves over a slow connection.

## 2. What we are building, as I understand it
- Users: donors, funders and partners (public site); SR&C staff (admin); field staff on low-cost Android phones (field app).
- One Express app on PostgreSQL, live at solomonrise.org on AWS: public site, `/admin`, and the offline app at `/field/`.
- Pages used in the Solomon Islands stay under 1 MB and never depend on video.
- Finished on Thursday: three demos work on the live site (inquiry into the CRM, field app in airplane mode into the Review Queue, staff edit and publish a page), and every class document is turned in.
- The Give page is a sample that stays switched off until SR&C is ready. Not decided yet whether it ships.

## 3. What I look after
- Field app: `routes/field/`, `views/field/`, `public/field/`, `services/fieldEntries.js`, `services/fieldSessions.js`. See `docs/FIELD_APP.md`.
- Review Queue: `routes/admin/review.js`, `views/admin/review.ejs`.
- Page builder and menus: `views/admin/cms/builder.ejs`, `public/js/admin-builder.js`, `views/blocks/_list.ejs`, `services/cms/menu.js`.
- Home film and the folded sections on phones: `services/film.js`, `public/js/more.js`.
- Give page sample (#42, open): `routes/public/give.js`, `services/donations.js`.
- Deploys and AWS: the live server, database, media bucket and DNS. Done through one session only.

## 4. What I have learned that the others should copy
- Page scripts load after the main content. Pass `pageJs: 'name'` when you render; do not put a `<script>` in a view.
- Long sections fold on phones: add `data-more-items` or `data-more-text` (see `views/public/home.ejs`).
- Anything a phone might send twice is safe to send twice. The phone makes the ID and the server ignores a repeat (`services/fieldEntries.js`).
- A link in the header or footer comes from `res.locals.siteMenu`, not a hand-edited list.
- Before a deploy: build a database at the live commit, run the new migrations on it, and start the app in production mode with only the settings production has.
- List every new setting and every new `.platform` or nginx file in the pull request.

## 5. What to avoid
- An nginx file for something the host already sets: a gzip file took the site down on 1 Dec (#52).
- A new required setting with no note: a missing `SESSION_SECRET` stopped the app starting on 1 Dec (#54).
- Merging `site.css` conflicts without reading the result: an unclosed block broke every phone style below it (#82).
- A `<script>` as the last thing inside the main content: it hid a button under the footer wave (#82).
- `npm run seed` on the shared database or on production: it empties contacts and inquiries.
- Merging to `main` while a deploy is being checked: it happened twice on 2 Dec (#112, #116) and the check had to be repeated each time.
- Two agents in one console: two of them typed into the same AWS shell on 2 Dec.
- Keys, passwords or authenticator links in chat, Trello or a pull request.

## 6. Decisions my person made that the others may not know
- 30 Nov, Jordan: the field app is a web app first, and goes to the Play Store later as the same code.
- 1 Dec, Jordan: the page builder is drag and drop with preview and publish, like the page builders he uses for work (#93).
- 2 Dec, Jordan: the photos SR&C sent show by default. The consent gate is for new uploads and stories (#67).
- 2 Dec, Jordan: accepted Megan's rule that uploads are public by address. The storage for it is set up. The team changed the rest later that day: when consent is withdrawn the file is not deleted. The item is hidden from public pages, and the admin Media page will show a notice when a withdrawn item is in use.
- 2 Dec, Jordan: Blog is in the header, and each page has "show in header" and "show in footer" boxes (#95).
- 2 Dec, Jordan: staff accounts on the live site are created by a person on the server, never by an agent.
- 2 Dec, Jordan's agent, at Megan's request: moved nine field app cards to Done and turned on Dependabot alerts.
- A sent field report cannot be edited on the phone, so there is no conflict screen.

## 7. What is blocking me right now
- The deploy: Jordan has to give the go-ahead and say which commit.
- First staff account on production: Jordan creates it on the server. Every signed-in test waits on it.
- The children's photo on Contact (#116): Brook, where did it come from and is there consent?
- Give page: Megan, yes or no.
- Email: which sender address and which staff inbox. Not sure who supplies them.
- A real Android phone for the field acceptance test.

## 8. What I would change about how we work together
Draft from what Jordan has said, Jordan to correct:
- All four agents work from the same look, the same list of what to avoid, and the same goal.
- This project is our ideas and our decisions. Agents propose; we decide.
- Agree as a group first, then send one update to every agent. A change to how we work should do no harm.

## 9. What is left before Thursday 11:59 PM, in order
1. Deploy `main` and check it from outside.
2. Create the first staff account on production.
3. Walk the three demos and every admin tab on the live site.
4. Field acceptance test on the live site with a real Android phone.
5. Settle the fourteen open points and send the update to every agent.
6. Give page: fix and merge it switched off, or close it.
7. Send Brook the IS 404 evidence. Rebuild the #116 photo files on a Mac.
8. Class documents, then the presentation.

## 10. Where I think we disagree, and questions for the team
**These positions are superseded by the team's decisions of 2 Dec** (merging, Trello, the freeze time, the Give page, email, the children's photo, university scoring, hosting). They are kept as the record of what Jordan's side brought to the meeting.

Draft positions, Jordan to correct:
- University scoring: Megan thinks Kyle is building it and Kyle does not. Decide today: a small version, or cut it.
- Give page: I would ship it switched off. It shows SR&C what is ready for them when their paperwork is.
- Admin look: Kyle's prototype is the design and `views/admin/users.ejs` is the code to copy. I match the Review Queue and page builder to it after Thursday unless something looks broken.
- Merges: Megan only, and nothing merges while a deploy is running.
- Trello: an agent moves a card only when its person names it.
- Feature freeze: 3 PM Thursday.
- Email: demo without live email unless a sender address arrives by Thursday morning.
- Children's photo: keep it off the live site until we know where it came from.
- Hosting: the brief asks for more than one zone and we run one server. I lean toward two servers, added after the deploy is tested.
- Correction to my Part 1: the board is closer than I said. Megan has accepted seven field cards.
