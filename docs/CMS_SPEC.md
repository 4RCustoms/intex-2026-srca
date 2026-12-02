# Page and blog editor (CMS): shared spec

The contract three builders work to in parallel. Each part owns its files; touch another part's files only where this spec says so.

**Goal:** beginner staff add and edit pages and blog posts, their title tags and meta descriptions, and photos, without touching code. Content lives in PostgreSQL as blocks; every block is drawn by a theme template, so pages stay on-brand. Drafts, publish, version history and restore.

**Base:** branch `feature/cms`, built on `feature/admin-story-photo-consent-shell` (staff login with MFA and roles, admin shell, photo consent).

## Already in place (do not rebuild)

- `services/cms/blocks.js`: `BLOCK_TYPES` (every block type, its label, hint and fields), `validateBlocks(blocks)` → `{ blocks, errors }` (cleans and checks everything), `mediaIds(blocks)`, `newBlock(type)`, `cleanUrl(url)`. **All three parts use this file and none of them change it** (if a change is needed, say so in your report).
- Packages installed: `sanitize-html`, `multer`, `sharp`, `sortablejs` (copied to `public/js/vendor/sortable.min.js`), `@aws-sdk/client-s3`. Do not add packages.
- Auth: `const { requireRole } = require('../../services/staffAuth')`; `requireRole('viewer' | 'editor' | 'admin')`. `res.locals.user` is the signed-in staff row (`staff_user_id`, `role`, ...). Viewers can look, editors and admins can change and publish.
- Admin router: `routes/admin/index.js` is mounted at `/` and its paths include `/admin/...`. Mount new admin routers there with one line each.
- Admin layout: see `views/admin/index.ejs`, `views/admin/partials/sidebar.ejs`, `topbar.ejs`, `public/css/admin.css`. Admin menu items: `services/adminNav.js` (`NAV`).
- Photo consent: table `media_consent_events` (`target_type` `photo`, `target_key` string), `services/mediaConsent.js` `activeKeys('photo')` returns the keys with current consent. Uploaded photos use `target_key = 'media:<media_id>'`.
- Public layout and SEO: `views/partials/top.ejs` / `bottom.ejs`, `services/seo.js` (`graphFor`), sitemap in `routes/public/index.js`, `services/results.js`, `views/partials/results.ejs`, `cards.ejs`, `share.ejs`, `img.ejs`.
- Rules: `AGENTS.md`, `BRAND_GUIDE.md`. Plain CSS and browser JS only. Comment the why.

## Block data shape

A page's content is a JSON array: `[{ "id": "<uuid>", "type": "<block type>", "data": { ...fields } }]`. Field kinds are listed at the top of `services/cms/blocks.js`. `media` fields hold a `media_id` number; `media_list` holds an array of them.

## Database

Migrations, one file each, exactly these names:

**`db/migrations/20261202_01_cms_content.js`** (Part A):
- `cms_entries`: `entry_id` serial PK; `type` enum `page`, `post`; `slug` varchar(120) not null; unique (`type`, `slug`); `title` varchar(160) not null; `status` enum `draft`, `published` default `draft`; `draft_blocks` jsonb not null default `[]`; `published_blocks` jsonb (null until first publish); `seo_title` varchar(70); `meta_description` varchar(170); `social_media_id` int null; `noindex` boolean default false; `excerpt` varchar(300) (posts); `featured_media_id` int null (posts); `author_staff_id` int refs `staff_users`; `published_at` timestamptz; `created_at`, `updated_at` timestamptz default now.
- `cms_revisions`: `revision_id` serial PK; `entry_id` refs `cms_entries` on delete cascade; `snapshot` jsonb not null (title, slug, blocks, all SEO fields, excerpt, featured_media_id); `note` varchar(160) (`Published`, `Restored from version N`, `Before AI edit`); `created_by` int refs `staff_users`; `created_at`.
- `cms_categories` (`category_id`, `slug` unique, `name`) and `cms_entry_categories` (`entry_id`, `category_id`, PK both).
- Enable row level security on each new table (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`), as the existing admin migrations do.

**`db/migrations/20261202_02_cms_media.js`** (Part C):
- `cms_media`: `media_id` serial PK; `storage` enum `local`, `s3`; `base_key` varchar(200) (path prefix of the variants); `original_name` varchar(200); `width`, `height` int (of the largest variant); `widths` jsonb (e.g. `[480, 960, 1600]`); `alt_text` varchar(200) not null; `shows_people` boolean not null default false; `uploaded_by` int refs `staff_users`; `created_at`. RLS on.

## Part A: editor and admin screens (owner: CMS core)

Files: the `20261202_01` migration, `services/cms/entries.js`, `services/cms/templates.js`, `routes/admin/cms.js`, `views/admin/cms/*`, `public/js/admin-editor.js`, `public/css/admin-editor.css`, one mount line in `routes/admin/index.js`, two entries in `services/adminNav.js` (Pages, Blog posts).

- `/admin/pages` and `/admin/posts`: list with title, status, last edited, address; "Add page" / "Add post" (choose a template: Blank, Landing page, Story, Program; posts start Blank). Duplicate, delete (editor+, with confirm).
- `/admin/pages/:id` (and posts): the editor.
  - Block list: "+ Add block" menu from `BLOCK_TYPES` (label and hint), each block as a card with its fields, drag to reorder (SortableJS), move up/down buttons for keyboard users, delete.
  - Rich text: a small toolbar (bold, italic, link, bulleted and numbered list) on a contenteditable area.
  - Media fields: a "Choose photo" button that opens a picker fed by `GET /admin/media/picker.json` (Part C); show the thumbnail once chosen.
  - SEO panel: title tag (count to 60), meta description (count to 160), address (slug, auto-filled from the title until edited), social image, "Hide from search engines", and a Google-style preview. Posts also get excerpt, featured image, categories.
  - Buttons: Save draft, Preview (opens `/admin/preview/:id` in a new tab), Publish, Unpublish. Show `validateBlocks` errors next to the block they belong to.
  - Version history: list of revisions; Restore (creates a new revision noted `Restored from version N`, then loads it as the draft).
- Server: always run `validateBlocks` on save; publish copies `draft_blocks` to `published_blocks`, sets `status = published`, `published_at` if empty, and writes a `Published` revision. Slugs: lowercase, a–z 0–9 and hyphens; reserved page slugs that existing routes own (`admin`, `login`, `logout`, `about`, `our-work`, `businesses`, `impact-map`, `accountability`, `get-involved`, `university-projects`, `contact`, `privacy`, `success-stories`, `blog`, `sitemap.xml`, `robots.txt`, `health`, `img`, `css`, `js`, `video`, `uploads`) are rejected with a clear message.
- Preview calls Part B's `renderEntry` (below) with `preview: true`. Until Part B is merged, a stub that prints the JSON is fine.
- `services/cms/entries.js` exports at least: `list(type)`, `get(id)`, `create({ type, title, template, staffId })`, `saveDraft(id, fields, staffId)`, `publish(id, staffId)`, `unpublish(id)`, `revisions(id)`, `restore(id, revisionId, staffId)`, `remove(id)`, `snapshotBeforeAi(id, staffId)` (writes a `Before AI edit` revision; for the later Gemini helper).

## Part B: public pages, blog and SEO (owner: CMS public)

Files: `services/cms/public.js`, `routes/public/cms.js`, `views/blocks/<type>.ejs` (one per type in `BLOCK_TYPES`), `views/public/cms-page.ejs`, `views/public/blog.ejs`, `views/public/blog-post.ejs`, block styles appended to `public/css/site.css` under a `/* CMS blocks */` comment, and these edits to existing files: mount line in `app.js` **after** the existing public routes and before the 404 handler; sitemap in `routes/public/index.js` lists published, non-noindex pages and posts and `/blog`; `services/seo.js` adds `BlogPosting` for posts and `FAQPage` when a page has a `faq` block.

- `GET /blog` (list of published posts, newest first, with featured image, excerpt, date; 10 per page), `GET /blog/:slug`, `GET /blog/category/:slug`, and `GET /:slug` for published pages. Unknown or unpublished → fall through to the 404.
- `renderEntry(req, res, entry, { preview })`: renders `published_blocks` (or `draft_blocks` when `preview`), sets `title` to `seo_title || title + ' | Solomon Rise & Care Association'`, `description` to `meta_description`, `noindex` when the entry says so or when previewing, breadcrumbs, and `shareImage` from `social_media_id`. Export it from `services/cms/public.js` for Part A's preview.
- Blocks render with existing theme classes (`.section`, `.wrap`, `.shot`, `.button`, `.cards`, `.figures`, `.lead`, `.badge`). The `hero` block uses the photo header style (`page-hero.ejs` look) and sets `overHero`. `results`, `businesses` and `share` reuse the existing partials and `services/results.js`. `video` shows a poster with a play button and only builds the YouTube/Vimeo iframe on click. `faq` uses `<details>`. `latest_posts` lists the newest published posts. `map` is a card linking to `/impact-map`. `inquiry` is a call-to-action box linking to `/contact?type=<inquiry_type>`.
- Photos come from Part C's `getMediaMap(ids)` (below). A missing or blocked photo (no consent) is simply skipped. Until Part C is merged, a stub returning `{}` is fine.
- Pages must stay light (AGENTS.md low-bandwidth rules): no new client libraries; lazy-load images below the first one.

## Part C: media library and uploads (owner: CMS media)

Files: the `20261202_02` migration, `services/cms/media.js`, `routes/admin/media.js`, `views/admin/media/*`, one mount line in `routes/admin/index.js`, one entry in `services/adminNav.js` (Media), one line in `app.js` only if needed to serve local uploads.

- `/admin/media`: grid of photos with alt text, size, "shows people" and consent status; upload (editor+); edit alt text; delete only if no page or post uses it (search `draft_blocks`, `published_blocks`, `featured_media_id`, `social_media_id`).
- Upload: `multer` memory storage, 10 MB limit, JPEG, PNG or WebP only. `sharp`: `.rotate()` (EXIF orientation), resize to widths 480, 960 and 1600 (never upscale), WebP quality about 70, **no metadata** (sharp drops EXIF and GPS unless `withMetadata` is called; never call it). Alt text required. A "This photo shows people" tick; when ticked, link to the existing consent screen to record consent for `target_key = 'media:<id>'`.
- Storage: when `MEDIA_BUCKET` (and `AWS_REGION`, default `us-east-2`) are set, upload variants to S3 under `uploads/<media_id>/<width>.webp` and build public URLs `https://<bucket>.s3.<region>.amazonaws.com/<key>`; otherwise write to `public/uploads/<media_id>/<width>.webp` (gitignored) and serve them as static files.
- `services/cms/media.js` exports `getMediaMap(ids)` → `{ [id]: { src, srcset, width, height, alt } }`, leaving out any photo with `shows_people` and no active consent (`activeKeys('photo')` contains `media:<id>`). Also `GET /admin/media/picker.json` (viewer+) → `[{ media_id, thumb, alt, shows_people, consented }]` for Part A's picker.

## Testing (every part)

- Local database only, **your own one** so the parts don't clash: Part A `srca_cms_a`, Part B `srca_cms_b`, Part C `srca_cms_c` (`createdb <name>`, then `DATABASE_URL=postgres://localhost:5432/<name> DATABASE_SSL=false`). Ports: A 3301, B 3302, C 3303. **Never** the shared Supabase database or production. Never run `npm run seed` on anything but your local database.
- Create a staff login with `node tools/create-staff-user.js` (read it first; it needs `SESSION_SECRET` and `MFA_ENCRYPTION_KEY`, see `.env.example`).
- Run `npm run migrate`, start the app on a spare port, and test the real flow in a browser or with curl: sign in, do your part, check the public result. Check a phone width (375 px) has no sideways scroll.
- Commit on your own branch with clear messages. Report: what you built, how you tested it, anything unfinished, and any change you needed in a file you do not own.
