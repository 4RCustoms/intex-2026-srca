# Jordan: alignment page

Drafted by Jordan's agent from the work in this repo, 2 Dec 2026. **Jordan has not edited this yet.** The last section is his to write.

## What I look after

- **Field app:** `routes/field/`, `views/field/`, `public/field/`, `services/fieldEntries.js`, `services/fieldSessions.js`. See `docs/FIELD_APP.md`.
- **Review Queue:** `routes/admin/review.js`, `views/admin/review.ejs`.
- **Page builder and menus:** `views/admin/cms/builder.ejs`, `public/js/admin-builder.js`, `views/blocks/_list.ejs`, `services/cms/menu.js`.
- **Home film and phone layout:** `services/film.js`, `views/partials/film.ejs`, `public/js/more.js`.
- **Deploys and AWS:** Elastic Beanstalk `srca-prod` in us-east-2, the media bucket, DNS. Done through my IS404 session only.

## Patterns to copy

- **Page scripts load after `</main>`.** Pass `pageJs: 'name'` when you render, and `views/partials/bottom.ejs` adds the script. Do not put a `<script>` inside a view.
- **Long parts fold on phones.** Add `data-more-items` or `data-more-text` (see `views/public/home.ejs`) and pass `pageJs: 'more'`.
- **Anything a phone sends twice must be safe to send twice.** The phone makes the ID; the server ignores a repeat (`services/fieldEntries.js`).
- **A new block type** goes in `services/cms/blocks.js`, a template in `views/blocks/`, and an icon in `admin-builder.js`. The builder shows the real public template, so there is no second copy to keep in step.
- **Staff forms that post to `/admin`** carry `<input type="hidden" name="_csrf" value="<%= csrfToken %>">`. Scripts send the `X-CSRF-Token` header.
- **A link in the header or footer** comes from `res.locals.siteMenu`, not from a hand-edited list.

## What to avoid

- **An nginx config file for something Beanstalk already sets.** A gzip file stopped nginx and took the site down on 1 Dec. Compression is in `app.js` (#52).
- **A new required setting with no note in the pull request.** A missing `SESSION_SECRET` stopped the app starting on 1 Dec (#54).
- **Merging `site.css` conflicts without reading the result.** A merge left an `@media` block unclosed and broke every phone style below it (#82).
- **A `<script>` as the last thing inside `<main>`.** It took the bottom padding meant for the last section and hid a button under the footer wave (#82).
- **`npm run seed` on the shared database or on production.** It empties contacts and inquiries.
- **Switching branches and running the app without `npm install`.** Packages from the other branch are missing and the error points at the wrong place.
- **Keys, passwords or authenticator links in chat, Trello or a pull request.** Staff accounts on the live site are made by a person on the server.
- **Sharing a console another agent is using.** Two agents typed into one AWS shell on 2 Dec. Say which tab is yours first.

## Decisions others must know

- 2 Dec: the 20 photos SRCA sent show by default. The consent gate is for new uploads and stories (#67).
- 2 Dec: uploads are public by address in S3. When consent is withdrawn, delete the file (#103, accepted by Jordan).
- 2 Dec: a sent field report cannot be edited, so there is no conflict screen. Megan to confirm on the Trello card.
- `MEDIA_BUCKET` is set in the same deploy as #103, not before.

## What I need from others

- **Megan:** a yes or no on the Give page (#42). The README says "No donate button".
- **Megan:** tell me when `main` is ready to deploy, and hold merges while a deploy runs.
- **Everyone:** list new settings and new nginx or `.platform` files in the pull request, so the deploy check catches them.
- **Kyle:** say where the Review Queue or the page builder differs from the approved admin design, and I will match it.

## What this project is for

_Jordan to write, two sentences._
