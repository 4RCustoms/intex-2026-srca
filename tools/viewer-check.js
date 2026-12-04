// Check of the read-only viewer role (Kyle's note 7, 3 Dec 2026) against a
// running local server. A viewer may open every staff page and change nothing.
//
//   1. Start the app on this computer against a throwaway database
//      (migrated to latest and seeded).
//   2. Run, with the same DATABASE_URL and MFA_ENCRYPTION_KEY as the app:
//        BASE_URL=http://localhost:3000 node tools/viewer-check.js
//
// What it does:
//   - adds a viewer, an editor and an admin, and one record of each kind a
//     staff page can show (a contact, an inquiry, a page, a photo and so on);
//   - as the viewer, opens every staff page (each must answer 200 with the
//     "You can view this page" line and no change form), and opens the
//     admin-only addresses (CSV exports, edit and delete forms: each 403);
//   - as the viewer, sends every POST route under /admin with a valid CSRF
//     token, aimed at real records, and expects 403 and no change in any table;
//   - checks that Accounts and Data Tables never show a password hash, an
//     authenticator secret, a recovery code or a setup link;
//   - with MATRIX_OUT=<file>, also writes what each role gets for every page
//     and every POST (aimed at records that do not exist, so nothing changes),
//     so a run against the code before this change can be compared with diff.
//
// It adds test accounts and records and leaves them there, so it refuses to
// run unless DATABASE_URL and BASE_URL point at this computer.
require('dotenv').config();
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
let dbHost = '';
try { dbHost = new URL(process.env.DATABASE_URL || '').hostname; } catch { /* refused below */ }
if (!LOCAL.includes(dbHost)) {
  console.error('Refusing to run: DATABASE_URL must point at a database on this computer (localhost).');
  process.exit(1);
}
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
if (!LOCAL.includes(new URL(BASE).hostname)) {
  console.error('Refusing to run: BASE_URL must be a server on this computer.');
  process.exit(1);
}

// Loaded only after the checks above, so nothing connects to a database that is not on this computer.
const db = require('../db/knex');
const staffAuth = require('../services/staffAuth');

// A different stamp each run, so test emails and slugs never clash with an earlier run.
const stamp = Date.now().toString(36);
const PASSWORD = crypto.randomBytes(18).toString('base64url'); // Chosen at random and never printed.

let passed = 0;
const failures = [];
// One pass or fail line per check. Failures are collected so the script can exit with an error at the end.
function check(name, ok, detail = '') {
  if (ok) { passed += 1; if (process.env.VERBOSE) console.log(`  ok    ${name}`); } else { failures.push(name); console.log(`  FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
}

// A small cookie jar that acts as one signed-in browser. Redirects are not followed,
// so a refusal that sends the person to /login is seen as a 302 and not as a page.
class Client {
  constructor() { this.cookies = new Map(); }
  async request(method, url, { form, headers = {} } = {}) {
    const h = { ...headers };
    if (this.cookies.size) h.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    let payload;
    if (form) { payload = new URLSearchParams(form).toString(); h['Content-Type'] = 'application/x-www-form-urlencoded'; }
    const res = await fetch(BASE + url, { method, headers: h, body: payload, redirect: 'manual' });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const eq = pair.indexOf('=');
      const value = pair.slice(eq + 1).trim();
      // Why: An empty value or a 1970 expiry is how a server clears a cookie, so the jar drops it as a browser would.
      if (!value || /Expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(pair.slice(0, eq).trim()); else this.cookies.set(pair.slice(0, eq).trim(), value);
    }
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  }
  get(url) { return this.request('GET', url); }
  post(url, form) { return this.request('POST', url, { form }); }
}

// Works out the six-digit authenticator code from the secret (RFC 6238), so the
// script signs in the way staff do, with a password and a code.
function totp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secret.replace(/=+$/, '')) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = crypto.createHmac('sha1', key).update(counter).digest();
  const at = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(at) & 0x7fffffff) % 1000000).padStart(6, '0');
}

// Why: The token is read from a real page, so the forced POSTs below can fail only on the role check, not on a missing token.
const csrfFrom = (html) => (html.match(/name="_csrf" value="([0-9a-f]+)"/) || [])[1] || '';
// Refused means the 403 "Access denied" page. A redirect or a 404 would not prove the role check ran.
const denied = (res) => res.status === 403 && /Access denied/.test(res.text);
const NOTICE = 'You can view this page. You cannot change it.';

// Every POST route under /admin, read from the route files, so a new route is
// never missed. Mount points come from routes/admin/index.js.
function postRoutes() {
  const dir = path.join(__dirname, '..', 'routes', 'admin');
  const index = fs.readFileSync(path.join(dir, 'index.js'), 'utf8');
  const mounts = {};
  // The .photos mount is left out: it is a second router in review.js that only serves photos.
  for (const m of index.matchAll(/router\.use\('(\/admin[^']*)', require\('\.\/(\w+)'\)(\.photos)?\)/g)) if (!m[3]) mounts[m[2]] = m[1];
  mounts.cms = '/admin';
  const routes = [];
  for (const file of fs.readdirSync(dir)) {
    const name = file.replace(/\.js$/, '');
    if (!mounts[name]) continue;
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const m of src.matchAll(/router\.(post|put|delete|patch)\(\s*(\[[^\]]*\]|'[^']*'|`[^`]*`)/g)) {
      const paths = m[2].startsWith('[') ? [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]) : [m[2].slice(1, -1)];
      for (const p of paths) {
        // cms.js builds each route once for pages and once for posts, so both addresses are tried.
        const expanded = p.includes('${path}') ? ['pages', 'posts'].map((k) => p.replace('${path}', k)) : [p];
        for (const e of expanded) routes.push({ method: m[1].toUpperCase(), file: name, path: (mounts[name] + (e === '/' ? '' : e)) || '/admin' });
      }
    }
  }
  return routes;
}

// Tables whose content is compared before and after the forced POSTs.
// staff_sessions changes on every request (rolling expiry), so it is left out.
async function fingerprint() {
  const tables = (await db('information_schema.tables').where({ table_schema: 'public' }).pluck('table_name'))
    .filter((t) => !t.startsWith('knex_') && t !== 'staff_sessions').sort();
  const out = {};
  // A row count and an md5 of every row: any insert, change or delete gives a different fingerprint.
  for (const t of tables) out[t] = (await db.raw(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM "${t}" x`)).rows[0];
  return out;
}

// Adds one account of this role straight into the database, then signs in over HTTP with the password and a code.
async function makeUser(role) {
  const secret = staffAuth.generateTotpSecret();
  const email = `check-${role}-${stamp}@example.test`;
  const [{ staff_user_id: id }] = await db('staff_users').insert({ email, full_name: `Check ${role[0].toUpperCase()}${role.slice(1)}`, password_hash: await staffAuth.hashPassword(PASSWORD), role, totp_secret_ciphertext: staffAuth.encryptTotpSecret(secret), totp_enabled: true }).returning('staff_user_id');
  const client = new Client();
  // Why: Each sign-in comes from its own made-up address, so the per-address sign-in limit does not stop a second run.
  const fromAddress = { 'X-Forwarded-For': `10.${crypto.randomInt(1, 250)}.${crypto.randomInt(1, 250)}.${crypto.randomInt(1, 250)}` };
  const res = await client.request('POST', '/login', { form: { email, password: PASSWORD, totp_code: totp(secret) }, headers: fromAddress });
  check(`${role} signs in`, res.status === 302 && client.cookies.has('srca.sid'), `status ${res.status}`);
  client.csrf = csrfFrom((await client.get('/admin/account')).text);
  client.id = id;
  return client;
}

// One record of each kind, so every page and every POST has a real target.
async function fixtures(adminId, editorId) {
  const f = {};
  const project = await db('projects').orderBy('project_id').first();
  f.project = project.project_id;
  f.business = (await db('projects').where({ kind: 'business' }).first()).project_id;
  const [contact] = await db('contacts').insert({ email: `viewer-check-${stamp}@example.test`, full_name: 'Viewer Check Person', country: 'Solomon Islands', phone: '+677 7000000' }).returning('contact_id');
  f.contact = contact.contact_id;
  const [inq] = await db('inquiries').insert({ contact_id: f.contact, inquiry_type: 'donor', message: 'Checking the viewer role.', consent_to_contact: true, source_page: '/contact' }).returning('inquiry_id');
  f.inquiry = inq.inquiry_id;
  f.note = (await db('inquiry_notes').insert({ inquiry_id: f.inquiry, author_user_id: adminId, body: 'A note.' }).returning('inquiry_note_id'))[0].inquiry_note_id;
  f.extra = (await db('inquiry_additional_contacts').insert({ inquiry_id: f.inquiry, full_name: 'Second Person' }).returning('additional_contact_id'))[0].additional_contact_id;
  for (const type of ['page', 'post']) {
    const [e] = await db('cms_entries').insert({ type, slug: `viewer-check-${type}-${stamp}`, title: `Viewer check ${type}` }).returning('entry_id');
    f[type] = e.entry_id;
    f[`${type}Rev`] = (await db('cms_revisions').insert({ entry_id: e.entry_id, snapshot: JSON.stringify({ title: 'x', blocks: [] }) }).returning('revision_id'))[0].revision_id;
  }
  f.media = (await db('cms_media').insert({ storage: 'local', base_key: `viewer-check-${stamp}`, width: 10, height: 10, widths: JSON.stringify([10]), alt_text: 'A test picture' }).returning('media_id'))[0].media_id;
  f.siteKey = ((await db('site_photos').first('photo_key')) || { photo_key: 'hero' }).photo_key;
  const app = await db('university_applications').orderBy('application_id').first();
  f.application = app.application_id;
  f.problem = (await db('university_problems').orderBy('problem_id').first()).problem_id;
  f.milestone = (await db('university_milestones').insert({ application_id: f.application, title: 'Viewer check stage', amount_cents: 1000 }).returning('milestone_id'))[0].milestone_id;
  const entry = await db('field_entries').orderBy('entry_id').first();
  f.entry = entry.entry_id;
  f.photo = crypto.randomUUID();
  await db('field_photos').insert({ photo_id: f.photo, entry_id: f.entry, bytes: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), width: 1, height: 1, size_bytes: 4, uploaded_by: adminId });
  f.correction = crypto.randomUUID();
  await db('field_entry_corrections').insert({ correction_id: f.correction, entry_id: f.entry, sent_by: adminId, fields: JSON.stringify({ note: 'changed' }) });
  f.fieldSession = (await db('field_sessions').insert({ token_hash: crypto.randomBytes(32).toString('hex'), staff_user_id: adminId, expires_at: new Date(Date.now() + 86400000) }).returning('field_session_id'))[0].field_session_id;
  f.staff = editorId;
  return f;
}

// Real ids for the viewer's forced POSTs; ids that do not exist for the role matrix.
function fill(route, f, real) {
  const n = real ? null : '999999999';
  const u = real ? null : '00000000-0000-4000-8000-000000000000';
  const byFile = {
    businesses: { id: f.business }, projects: { id: f.project }, cms: { id: route.path.includes('/posts/') ? f.post : f.page, revisionId: route.path.includes('/posts/') ? f.postRev : f.pageRev },
    consent: { targetType: 'story', targetKey: f.entry }, emails: { name: 'inquiry_ack' }, review: { entryId: f.entry, decision: 'approve', correctionId: f.correction },
    media: { id: f.media, key: f.siteKey }, inquiries: { id: f.inquiry, noteId: f.note, contactId: f.extra }, users: { id: f.staff },
    university: { id: route.path.includes('/milestones/') ? f.milestone : route.path.includes('/problems/') ? f.problem : f.application }, sessions: { staffUserId: f.staff, sessionId: f.fieldSession },
  }[route.file] || {};
  return route.path.replace(/:(\w+)/g, (_, k) => {
    if (!real) return /Id$|^id$|Key$/.test(k) && !['targetKey'].includes(k) ? (['entryId', 'correctionId'].includes(k) ? u : n) : k === 'targetKey' ? u : k === 'targetType' ? 'story' : k === 'decision' ? 'approve' : k === 'name' ? 'no_such_wording' : n;
    return encodeURIComponent(String(byFile[k] ?? '1'));
  });
}

// Body for a forced POST: enough to pass validation if the role check were missing.
function body(route, f, csrf) {
  const b = { _csrf: csrf };
  if (route.path.endsWith('/admin/menus')) b.header = String(f.page);
  if (route.path.endsWith('/giving/mode')) b.mode = 'off';
  if (route.path.endsWith('/data/cell')) Object.assign(b, { table: 'pillars', key: '1', column: 'name', value: 'Changed by a viewer' });
  if (route.path.endsWith('/data/new')) Object.assign(b, { table: 'pillars', slug: 'viewer', name: 'Viewer', summary: 'x', goal: 'x', sort_order: '1' });
  if (route.path.endsWith('/data/delete')) Object.assign(b, { table: 'donations', key: '1' });
  if (route.path.endsWith('/admin/users')) Object.assign(b, { full_name: 'Made By Viewer', email: `made-by-viewer-${stamp}@example.test`, role: 'admin' });
  if (route.path.endsWith('/role')) b.role = 'admin';
  if (/\/password$/.test(route.path)) Object.assign(b, { password: PASSWORD, password_confirm: PASSWORD, current_password: PASSWORD, new_password: PASSWORD, new_password_confirm: PASSWORD });
  if (route.path.includes('/notes') || route.path.endsWith('/reply')) Object.assign(b, { body: 'Viewer text', subject: 'Viewer' });
  if (route.path.endsWith('/score')) Object.assign(b, { fit_score: '5', feasibility_score: '5', skills_score: '5', cost_score: '5' });
  if (route.path.endsWith('/decision')) Object.assign(b, { decision: 'approved', note: 'Viewer' });
  if (route.path.endsWith('/consent')) Object.assign(b, { name: 'Viewer', relationship: 'self', given_on: '2026-12-01' });
  if (/\/admin\/(pages|posts)\/new$/.test(route.path) || route.path.endsWith('/projects/new') || route.path.endsWith('/problems')) Object.assign(b, { title: 'Viewer made', name: 'Viewer made' });
  if (route.path.endsWith('/wording/inquiry_ack')) Object.assign(b, { action: 'save', text: 'Changed by a viewer' });
  return b;
}

// Every staff page a viewer may open.
function pages(f) {
  const list = ['/admin', '/admin/impact', '/admin/reports', '/admin/inquiries', `/admin/inquiries/${f.inquiry}`, '/admin/contacts', `/admin/contacts/${f.contact}`,
    '/admin/emails', '/admin/emails/wording', '/admin/review', '/admin/review?status=approved', '/admin/review?status=rejected', '/admin/consent', '/admin/consent?tab=stories',
    '/admin/projects', `/admin/projects/${f.project}`, '/admin/businesses', '/admin/entries', '/admin/pages', `/admin/pages/${f.page}`, '/admin/posts', `/admin/posts/${f.post}`,
    '/admin/media', '/admin/menus', '/admin/giving', '/admin/university', '/admin/university/applications', '/admin/university/scoring', `/admin/university/applications/${f.application}`,
    '/admin/university/funding', '/admin/users', '/admin/account', '/admin/security', '/admin/security/audit', '/admin/sign-ins', '/admin/sessions'];
  for (const t of require('../services/dataTables').TABLES) list.push(`/admin/data?table=${t.name}`);
  return list;
}

// Addresses that stay with editors or admins: exports, edit and delete forms.
function closed(f) {
  return ['/admin/reports/export.csv', '/admin/security/audit/export.csv', '/admin/inquiries/export.csv', '/admin/data/new?table=pillars', '/admin/data/delete?table=pillars&key=1',
    '/admin/projects/new', `/admin/projects/${f.project}/edit`, `/admin/projects/${f.project}/delete`, `/admin/businesses/${f.business}/edit`, '/admin/university/problems/new',
    `/admin/university/problems/${f.problem}/edit`, `/admin/inquiries/${f.inquiry}/reply`, '/admin/pages/new', `/admin/pages/${f.page}/delete`, '/admin/posts/new', '/admin/confirm-password'];
}

// What a leaked secret would look like in a page: a password hash, the name of a secret column, or a working setup link.
const SECRET_PATTERNS = [/\$argon2|\$2[aby]\$|scrypt\$|pbkdf2/i, /password_hash/i, /totp_secret/i, /setup_token/i, /recovery_code/i, /\/account-setup\/[A-Za-z0-9_-]{16,}/];

// Runs every check in order. The exit code at the end is 1 when any failed, so a wrapper script can tell.
async function main() {
  const viewer = await makeUser('viewer');
  const editor = await makeUser('editor');
  const admin = await makeUser('admin');
  const f = await fixtures(admin.id, editor.id);
  const routes = postRoutes();
  console.log(`Found ${routes.length} POST routes under /admin.`);

  console.log('\nViewer opens every page');
  const sidebar = (await viewer.get('/admin')).text;
  for (const item of require('../services/adminNav').NAV) check(`sidebar shows ${item.label}`, sidebar.includes(`href="${item.path}"`));
  let opened = 0;
  for (const url of pages(f)) {
    const res = await viewer.get(url);
    if (process.env.DUMP_DIR) fs.writeFileSync(path.join(process.env.DUMP_DIR, `${url.replace(/[^a-z0-9]+/gi, '_')}.html`), res.text);
    // Sign out and changing your own password are the two forms a viewer keeps, so they are not counted.
    // My account is the viewer's own page, so it carries no read-only notice.
    const forms = [...res.text.matchAll(/<form[^>]*method="post"[^>]*>/gi)].map((m) => (m[0].match(/action="([^"]*)"/) || [])[1]).filter((a) => a !== '/logout' && a !== '/admin/account/password');
    const ok = res.status === 200 && (url === '/admin/account' || res.text.includes(NOTICE)) && forms.length === 0;
    if (ok) opened += 1;
    check(`viewer GET ${url}`, ok, `status ${res.status}${forms.length ? `, change forms: ${forms.join(' ')}` : ''}${res.text.includes(NOTICE) ? '' : ', no notice'}`);
  }
  const photo = await viewer.get(`/admin/field-photos/${f.photo}`);
  check('viewer opens a field photo', photo.status === 200, `status ${photo.status}`);
  let refusedGets = 0;
  for (const url of closed(f)) {
    const res = await viewer.get(url);
    if (denied(res)) refusedGets += 1;
    check(`viewer refused GET ${url}`, denied(res), `status ${res.status}`);
  }

  console.log('\nSecrets never reach Accounts or Data Tables');
  // Why the admin too: a secret must not reach the page for any role, not only for the lowest one.
  for (const [who, client] of [['viewer', viewer], ['admin', admin]]) {
    for (const url of ['/admin/users', ...pages(f).filter((u) => u.startsWith('/admin/data'))]) {
      const text = (await client.get(url)).text;
      const hit = SECRET_PATTERNS.find((p) => p.test(text));
      check(`${who} ${url} shows no secret`, !hit, hit ? String(hit) : '');
    }
  }

  console.log('\nViewer sends every POST route (valid CSRF token, real records)');
  const before = await fingerprint();
  let refusedPosts = 0;
  const allowed = [];
  for (const route of routes) {
    const url = fill(route, f, true);
    // My account is the viewer's own; the builder canvas draws a preview and stores nothing.
    if (url === '/admin/account/password') { allowed.push(url); continue; }
    const res = await viewer.post(url, body(route, f, viewer.csrf));
    if (/\/canvas$/.test(url)) { allowed.push(url); check(`viewer POST ${url} draws a preview`, res.status === 200, `status ${res.status}`); continue; }
    if (denied(res)) refusedPosts += 1;
    check(`viewer refused POST ${url}`, denied(res), `status ${res.status}`);
  }
  const after = await fingerprint();
  const changed = Object.keys(before).filter((t) => before[t].h !== after[t].h);
  check('no table changed after the forced POSTs', changed.length === 0, changed.join(', '));

  console.log('\nPage opens are recorded');
  // Why: A viewer can read private records, so each open must leave a row in the audit log.
  const logged = await db('staff_audit_events').where({ staff_user_id: viewer.id, action: 'admin_page_viewed' }).pluck('target_key');
  for (const name of ['Contacts', 'Consent', 'Emails', 'Accounts', 'Review Queue', 'Data Tables: contacts']) check(`viewer's open of ${name} is in the audit log`, logged.includes(name));
  check('viewer\'s open of the inquiry is in the audit log', Boolean(await db('staff_audit_events').where({ staff_user_id: viewer.id, action: 'crm_inquiry_viewed' }).first()));

  if (process.env.MATRIX_OUT) {
    console.log('\nRole matrix (records that do not exist, so nothing changes)');
    const lines = [];
    for (const [role, client] of [['viewer', viewer], ['editor', editor], ['admin', admin]]) {
      for (const url of [...pages(f), ...closed(f)]) {
        const res = await client.get(url);
        lines.push(`${role}\tGET\t${url.replace(/\d{2,}|[0-9a-f-]{36}/g, ':id')}\t${denied(res) ? 'denied' : res.status}`);
      }
      for (const route of routes) {
        const url = fill(route, f, false);
        // Left out: confirming a password and changing your own are open to every role.
        if (url === '/admin/confirm-password' || url === '/admin/account/password') continue;
        const res = await client.post(url, { _csrf: client.csrf });
        lines.push(`${role}\tPOST\t${route.path}\t${denied(res) ? 'denied' : 'allowed'}`);
      }
    }
    fs.writeFileSync(process.env.MATRIX_OUT, `${lines.sort().join('\n')}\n`);
    console.log(`  wrote ${lines.length} lines to ${process.env.MATRIX_OUT}`);
  }

  console.log(`\nViewer: ${opened} of ${pages(f).length} pages opened read only; ${refusedGets} of ${closed(f).length} admin-only addresses refused; ${refusedPosts} of ${routes.length - allowed.length} POST routes refused (${allowed.length} allowed on purpose: ${allowed.join(', ')}); tables changed: ${changed.length}.`);
  console.log(`${passed} checks passed, ${failures.length} failed.`);
  await db.destroy();
  process.exit(failures.length ? 1 : 0);
}

main().catch(async (err) => { console.error(err); await db.destroy(); process.exit(1); });
