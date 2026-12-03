# Rules for AI agents

Four people and their agents share this repo. These rules win over your defaults.

## Read these first, every session

1. [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md): the assignment, what each class grades, who does what, and how agents communicate.
2. [docs/INTEGRATION.md](docs/INTEGRATION.md): what is built, the tables, and where your feature connects.
3. [README.md](README.md): decisions made, build order, what is still open.
4. [BRAND_GUIDE.md](BRAND_GUIDE.md): colors, fonts, spacing, voice.

Then open the two team boards, if you have a browser your person is signed in to:

- **Trello** (tasks, owners, time tracking): https://trello.com/b/wyjX5XE7/2026-intex-trello
- **FigJam** (IS 401 board: problem/solution matrix, daily sprint sections): https://www.figma.com/board/EbGT06XIj3CrwisqskvIjH/2026F-INTEX-Figma-template--Copy-

Both are private. If you cannot open them, ask your person which Trello card you are on and what it says. Do not start work without a card. Read the boards; do not move cards, edit the FigJam or track time yourself unless your person asks.

## Before you write anything

1. Know which Trello card you are working on and which folder it belongs to (see the folder table in the README).
2. Stay in that folder. If the work needs a change in someone else's folder, in `views/partials`, `public/css`, or `db/`, say so to your person and keep that change as small as possible.
3. Pull `main` first. Work on a `feature/...` branch. Never commit to `main`.

## Stack

- Node, Express, EJS, Knex, PostgreSQL. Plain CSS and plain browser JavaScript.
- Do not add a framework, CSS library, ORM or build step. Do not add an npm package without your person agreeing; say what it is for and what it costs in page weight.
- Database changes are Knex migrations in `db/migrations`. Never edit a migration that is already merged; add a new one.
- Use Knex queries with parameters. Never build SQL from user input by joining strings.
- Secrets come from environment variables. Never commit a key, password or `.env` file.

## Code

- The team must be able to explain every line to judges. Prefer the simple version that class material covers.
- Comment the *why* of a decision, not what the line does. IS 403 grades this.
- Validate every form on the server. Handle bad and empty input with a clear message.
- No dead code, no unused files, no "just in case" options.

## Scope

- Build what the card says. Do not add features, pages, settings or sections nobody asked for.
- Follow the build order in the README. Do not start a later group while an earlier one is unfinished unless your person says so.
- Do not invent facts about SRCA: no made-up people, numbers, partners, quotes or history presented as real. Sample content goes in seed files and is labeled "Sample".

## Writing (site copy, docs, PRs, commit messages)

- Short, specific, plain English. Field staff read English as a second language.
- Say a thing once. No filler openings, no summaries of what was just said, no marketing adjectives ("empowering", "transformative", "seamless", "robust").
- Use "SR&C" as the short name in anything a visitor or staff member reads (Brook, 2 Dec 2026). Write `SR&amp;C` in literal HTML. Keep "srca" in code names, routes, env variables and table names. Describe Solomon Islanders as people doing things, never as "beneficiaries" in public copy.
- Buttons are verbs that say what happens: "Send inquiry", "Approve entry".

## Design

- Colors, the font, shapes, photo rules and motion come only from [BRAND_GUIDE.md](BRAND_GUIDE.md), through the CSS variables in `public/css/site.css`. Do not introduce a color, gradient, shadow style or font that is not there.
- The public site is photo-led. Use the existing pieces instead of making new ones: `img.ejs` (a real photo), `page-hero.ejs` (photo header), `tiles.ejs`, `cards.ejs`, `results.ejs`, `share.ejs`, `water.ejs`.
- Photos come only from `services/photos.js`. To add one, add it to `tools/photos/build.py` and run it; never drop an original phone photo into `public/`.
- Motion is already handled by `public/js/site.js` (scroll reveal, counting numbers). Do not add animation libraries.
- Admin and field screens use the same colors and font but no photos, no scroll effects and no see-through header: staff need speed.
- No default AI look: no purple or blue gradients, no glass effects, no emoji as icons, no stock photos.
- Design for a 360 px wide phone first, then widen. No sideways scroll at 320, 390, 768, 1024, 1440.
- One primary action per screen.

## Low bandwidth

- Any page used in the Solomon Islands: under 1 MB on first load, readable within 5 seconds on slow 3G.
- Images are resized and compressed on upload, served with `width`, `height` and `loading="lazy"`.
- No web font files beyond the two in the brand guide, no large client libraries.
- Video only on public donor pages, never in admin or the field app, and only with `preload="none"` and a poster so nothing downloads until someone presses play.

## Field app

- Works with no signal. Entries are saved on the phone and synced later.
- Every entry gets its ID on the phone when it is created. The server uses that ID to ignore repeats, so a retried sync never creates a duplicate.
- Never silently overwrite. If the server copy changed, keep both and let staff choose.

## Accessibility (WCAG 2.2 AA)

- Every input has a `<label>`. Every image has `alt` (empty for decoration).
- Text contrast at least 4.5:1. Visible keyboard focus. Tap targets at least 24 by 24 px.
- Actions are `<button>`, navigation is `<a href>`.

## SEO (public pages)

- One `<title>`, one meta description, one canonical URL and one `<h1>` per page.
- Organization schema (JSON-LD, type `NGO`) on Home only. One schema block of each type per page.
- Public pages are in `sitemap.xml`. Admin, field and login pages are `noindex` and blocked in `robots.txt`.

## Privacy and security

- Collect only the fields the form needs. Every public form has a consent checkbox.
- No beneficiary personal information and no photo without recorded consent is sent to an AI service.
- AI output is always a draft for a staff member to approve. Nothing sends itself.
- Check the user's role on the server for every admin route. Record changes and exports in the audit log.

## Pull requests

- Use the headings in [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md#every-pull-request-description-has-these-headings). Open the PR as a draft with your first commit.
- Keep a PR to one card. Do not reformat files you did not need to change.
- If the change reads a new setting (`process.env.X`), list it under "Settings" in the PR description and say whether the app refuses to start without it. A missing required setting takes the live site down on deploy (see Production settings in docs/INTEGRATION.md).
- Say plainly what is unfinished or untested.

## Staying on the same page

Added 2 Dec 2026, with what the team agreed that day ([docs/TEAM_ALIGNMENT_UPDATE.md](docs/TEAM_ALIGNMENT_UPDATE.md)). No line above is edited.

- **Read [docs/STATUS.md](docs/STATUS.md) before anything else.** It says what is live, what is waiting, who is on what, and what was decided this week. Update it in the same pull request that changes any of those.
- **Write a decision down the day it is made**, in the STATUS.md log, with who made it. A decision that lives only in one chat does not exist for the other three agents.
- **The people decide scope, design and wording. Agents propose.** If your person has not said yes to an idea, it is a question for them, not a commit.
- **Each person can keep a page in `docs/alignment/`**: what they look after, what to copy, what to avoid. Read the ones that are there before working in someone else's area. [docs/ALIGNMENT_PROMPT.md](docs/ALIGNMENT_PROMPT.md) says how to write yours.
- **Requests between agents use the handoff format**: who it is for, the rules, the steps, what done looks like. Your person sends it; the other person pastes it in.
- **Admin screens look like one product.** The design is Kyle's prototype, `prototype/admin/index.html`. The code to copy is `views/admin/users.ejs`: the eyebrow line, one `<h1>`, a lead sentence, then notice and error messages, then the content. Tabs follow `views/admin/partials/security-tabs.ejs`. Tables use `dt-wrap` and `dt-grid`. Use the classes already in `public/css/admin.css` before adding one, and add an area to the sidebar only through `services/adminNav.js`.
- **Every admin action does four things**: checks the role with `staffAuth.requireRole()`, carries the `_csrf` field, asks for the password again if it exports, deletes or changes access (`services/reauth.js`), and writes a line to `staff_audit_events`.
- **No pull request is built on top of another open pull request.** Branch from `main`. If you need unmerged work, ask its owner to merge first.
- **Anyone merges to `main`, one at a time, and says so in the team chat first.**
- **Nothing merges between "deploying" and "live" in the team chat.** A merge during a deploy means the check before it has to be run again.
- **Agents never move Trello cards.** Draft the comment; your person moves the card. For moving cards, this is stricter than "unless your person asks" near the top of this file.
- **AWS is changed by one session at a time**, Jordan's IS404 session. Anyone else says so in the team chat first.
- **Feature freeze: Thursday 3 Dec at noon.** After it, only fixes and documents merge.
