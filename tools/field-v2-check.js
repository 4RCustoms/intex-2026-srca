// End-to-end check of the field app v2 (docs/FIELD_APP_V2.md) against a
// running local server. It signs in the way people do (over HTTP), sends every
// record shape twice, and reads the database to see what was really saved.
//
//   1. Start the app on this computer against a throwaway database
//      (migrated to latest and seeded).
//   2. Run, with the same DATABASE_URL and MFA_ENCRYPTION_KEY as the app:
//        BASE_URL=http://localhost:3000 node tools/field-v2-check.js
//      For a production-shaped server add HOST_HEADER=solomonrise.org; the
//      script then also sends X-Forwarded-Proto: https.
//
// It adds test accounts and reports and leaves them there, so it refuses to
// run unless DATABASE_URL points at this computer.
require('dotenv').config();
const crypto = require('node:crypto');

const dbUrl = process.env.DATABASE_URL || '';
let dbHost = '';
try { dbHost = new URL(dbUrl).hostname; } catch { /* not an address: refused below */ }
if (!['localhost', '127.0.0.1', '[::1]'].includes(dbHost)) {
  console.error('Refusing to run: DATABASE_URL must point at a database on this computer (localhost).');
  process.exit(1);
}
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(BASE).hostname)) {
  console.error('Refusing to run: BASE_URL must be a server on this computer.');
  process.exit(1);
}

// Loaded only after the checks above, so nothing connects to a database that is not on this computer.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const db = require('../db/knex');
const staffAuth = require('../services/staffAuth');
const results = require('../services/results');
const accountability = require('../services/accountability');

const HOST_HEADER = process.env.HOST_HEADER || '';
const stamp = Date.now().toString(36);
// Chosen at random each run and never printed.
const PASSWORD = crypto.randomBytes(18).toString('base64url');
// 400 days: how long a field sign-in lasts, the longest a browser keeps a cookie (routes/field/auth.js).
const YEAR_SECONDS = 400 * 24 * 3600;

let passed = 0;
const failures = [];
// One pass or fail line per check. Failures are collected so the script ends with an error if any failed.
function check(name, ok, detail = '') {
  if (ok) { passed += 1; console.log(`  ok    ${name}`); } else { failures.push(name); console.log(`  FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
}

// A small cookie jar: one per "browser" or "phone".
class Client {
  constructor() { this.cookies = new Map(); }
  header() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '); }
  async request(method, url, { form, json, body, headers = {} } = {}) {
    const h = { ...headers };
    if (HOST_HEADER) { h['X-Forwarded-Host'] = HOST_HEADER; h['X-Forwarded-Proto'] = 'https'; h.Host = HOST_HEADER; }
    if (this.cookies.size) h.Cookie = this.header();
    let payload = body;
    if (form) { payload = new URLSearchParams(form).toString(); h['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (json !== undefined) { payload = JSON.stringify(json); h['Content-Type'] = 'application/json'; }
    const res = await rawRequest(method, BASE + url, h, payload);
    for (const line of res.setCookie) {
      const [pair] = line.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      // Why: An empty value or a 1970 expiry is how a server clears a cookie, so the jar drops it as a browser would.
      if (!value || /Expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name); else this.cookies.set(name, value);
    }
    return res;
  }
  get(url, o) { return this.request('GET', url, o); }
  post(url, o) { return this.request('POST', url, o); }
}

// Why node:http and not fetch: fetch does not let a script set the Host
// header, which the production-shaped server needs.
function rawRequest(method, url, headers, payload) {
  const u = new URL(url);
  const lib = require(u.protocol === 'https:' ? 'node:https' : 'node:http');
  return new Promise((resolve, reject) => {
    const req = lib.request({ method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, setCookie: res.headers['set-cookie'] || [], text, json });
      });
    });
    req.on('error', reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

// Each sign-in try comes from its own made-up address, so the "10 tries per
// 15 minutes per address" limit does not stop a second run of this script.
const fromAddress = () => ({ 'X-Forwarded-For': `10.${crypto.randomInt(1, 250)}.${crypto.randomInt(1, 250)}.${crypto.randomInt(1, 250)}` });

// Works out the six-digit authenticator code from the secret (RFC 6238), so the
// admin signs in the way staff do, with a password and a code.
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

const uuid = () => crypto.randomUUID();
// The CSRF token is read from a real page, the way a browser gets it.
const csrfFrom = (html) => (html.match(/name="_csrf" value="([0-9a-f]+)"/) || [])[1] || '';
const count = async (table, where = {}) => Number((await db(table).where(where).count('* as n').first()).n);
// Row counts of every table a report can write to, compared before and after a
// send to prove that a repeat or a refused send added nothing.
const TABLES = ['field_entries', 'people', 'workers', 'entry_people', 'entry_materials', 'entry_wages', 'field_photos', 'field_entry_corrections', 'media_consent_events', 'staff_audit_events'];
const snapshot = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await count(t)])));
const maxAgeOf = (res, name) => {
  const line = res.setCookie.find((c) => c.startsWith(`${name}=`));
  const m = line && line.match(/Max-Age=(\d+)/i);
  return m ? Number(m[1]) : null;
};

// Runs every check in order. Later checks use the accounts and reports that earlier ones made.
async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const projects = await db('projects as p').join('pillars as pl', 'pl.pillar_id', 'p.pillar_id').select('p.project_id', 'p.kind', 'pl.slug', 'pl.pillar_id');
  const business = projects.find((p) => p.kind === 'business');
  const school = projects.find((p) => p.slug === 'education');
  const other = projects.find((p) => p.kind !== 'business' && p.slug !== 'education');
  if (!business || !school || !other) throw new Error('The database needs a business, an Education project and one other project. Run the seed first.');

  console.log('\nSetting up an admin and an editor');
  // The admin and the editor are made the way tools/create-staff-user.js makes
  // them. The employee is made through the real Staff Accounts form below.
  const secret = staffAuth.generateTotpSecret();
  const hash = await staffAuth.hashPassword(PASSWORD);
  const adminEmail = `check-admin-${stamp}@example.test`;
  const editorEmail = `check-editor-${stamp}@example.test`;
  const employeeEmail = `check-field-${stamp}@example.test`;
  const [{ staff_user_id: adminId }] = await db('staff_users').insert({ email: adminEmail, full_name: 'Check Admin', password_hash: hash, role: 'admin', totp_secret_ciphertext: staffAuth.encryptTotpSecret(secret), totp_enabled: true }).returning('staff_user_id');
  await db('staff_users').insert({ email: editorEmail, full_name: 'Check Editor', password_hash: hash, role: 'editor', totp_secret_ciphertext: staffAuth.encryptTotpSecret(staffAuth.generateTotpSecret()), totp_enabled: true });

  const admin = new Client();
  let res = await admin.post('/login', { form: { email: adminEmail, password: PASSWORD, totp_code: totp(secret) }, headers: fromAddress() });
  check('admin signs in at /login with password and authenticator code', res.status >= 300 && res.status < 400 && admin.cookies.has('srca.sid'), `status ${res.status}`);
  res = await admin.get('/admin/users');
  const csrf = csrfFrom(res.text);
  check('Staff Accounts page opens and has a _csrf field', res.status === 200 && Boolean(csrf), `status ${res.status}`);

  console.log('\nEmployee account');
  res = await admin.post('/admin/users', { form: { full_name: 'Check Field', email: employeeEmail, role: 'employee', password: PASSWORD, password_confirm: PASSWORD } });
  check('creating an employee without _csrf is refused', res.status === 403, `status ${res.status}`);
  res = await admin.post('/admin/users', { form: { _csrf: csrf, full_name: 'Check Field', email: employeeEmail, role: 'employee', password: PASSWORD, password_confirm: PASSWORD } });
  check('admin creates a field employee with a typed password', res.status === 302 && /done=employee/.test(res.headers.location || ''), `status ${res.status} ${res.headers.location || ''}`);
  const employee = await db('staff_users').where({ email: employeeEmail }).first();
  check('employee row: role employee, a real hash, no authenticator, no setup link', Boolean(employee) && employee.role === 'employee' && employee.password_hash !== 'not-set' && !employee.password_hash.includes(PASSWORD) && !employee.totp_enabled && !employee.setup_token_hash);
  if (!employee) throw new Error('The employee was not created; the rest cannot run.');
  const empId = employee.staff_user_id;
  check('audit: staff_created by the admin', await count('staff_audit_events', { action: 'staff_created', staff_user_id: adminId, target_key: String(empId) }) === 1);

  console.log('\nField sign-in');
  const phone = new Client();
  res = await phone.get('/field/api/me');
  check('signed out: /field/api/me is 401 with the plain sentence', res.status === 401 && res.json && res.json.error === 'Sign in to send reports.');
  res = await phone.get('/field/login');
  check('field sign-in page asks for email and password only', res.status === 200 && /name="email"/.test(res.text) && /name="password"/.test(res.text) && !/totp|authenticator/i.test(res.text));
  res = await phone.post('/field/login', { form: { email: employeeEmail, password: `${PASSWORD}x` }, headers: fromAddress() });
  check('wrong password is 401 and sets no cookie', res.status === 401 && !phone.cookies.has('srca.field'), `status ${res.status}`);
  res = await phone.post('/field/login', { form: { email: employeeEmail, password: PASSWORD }, headers: { ...fromAddress(), 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile' } });
  const cookieLine = res.setCookie.find((c) => c.startsWith('srca.field=')) || '';
  check('employee signs in with email and password: 303 to /field/', res.status === 303 && res.headers.location === '/field/', `status ${res.status}`);
  check('cookie lasts 400 days, HttpOnly, SameSite=Strict, Path=/field', maxAgeOf(res, 'srca.field') === YEAR_SECONDS && /HttpOnly/i.test(cookieLine) && /SameSite=Strict/i.test(cookieLine) && /Path=\/field/i.test(cookieLine), cookieLine.replace(/=[^;]+/, '=…'));
  if (HOST_HEADER) check('cookie is Secure on the production-shaped server', /; Secure/i.test(cookieLine));
  const session = await db('field_sessions').where({ staff_user_id: empId }).whereNull('revoked_at').first();
  const daysLeft = session ? (new Date(session.expires_at) - Date.now()) / 86400000 : 0;
  check('session row: 400 days, a device label, only a hash of the token', Boolean(session) && daysLeft > 399.9 && daysLeft <= 400 && Boolean(session.device_label) && session.token_hash !== decodeURIComponent(phone.cookies.get('srca.field') || ''), `days ${daysLeft.toFixed(2)}`);
  check('audit: sign_in_field for the employee', await count('staff_audit_events', { action: 'sign_in_field', staff_user_id: empId }) === 1);

  res = await phone.get('/field/api/me');
  check('/field/api/me answers staff_user_id, name, role', res.status === 200 && res.json.staff_user_id === empId && res.json.name === 'Check Field' && res.json.role === 'employee' && Object.keys(res.json).length === 3);
  check('/field/api/me sends the cookie again for 400 days', maxAgeOf(res, 'srca.field') === YEAR_SECONDS);
  res = await phone.get('/field/api/projects');
  check('within the hour another call sends no cookie', res.status === 200 && maxAgeOf(res, 'srca.field') === null);
  // Set the phone as last used two hours ago with ten days left, so the next call is past the one-hour renewal mark.
  await db('field_sessions').where({ field_session_id: session.field_session_id }).update({ last_used_at: new Date(Date.now() - 2 * 3600 * 1000), expires_at: new Date(Date.now() + 10 * 86400000) });
  res = await phone.get('/field/api/projects');
  const renewed = await db('field_sessions').where({ field_session_id: session.field_session_id }).first();
  check('after an hour the next call renews: cookie re-sent, expiry back to 400 days', res.status === 200 && maxAgeOf(res, 'srca.field') === YEAR_SECONDS && (new Date(renewed.expires_at) - Date.now()) / 86400000 > 399.9);
  check('project list carries pillar_slug and is_business', Array.isArray(res.json) && res.json.every((p) => 'pillar_slug' in p && typeof p.is_business === 'boolean'));

  console.log('\nRecords, each sent twice');
  const P = { mary: uuid(), tom: uuid(), worker: uuid() };
  const ids = { visit: uuid(), story: uuid(), monthly: uuid(), named: uuid(), headcount: uuid(), fees: uuid(), supplies: uuid(), old: uuid(), biz: uuid(), bizMonthly: uuid() };
  const twoMonthsAgo = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 2, 1)).toISOString().slice(0, 7);
  const common = (entryId, projectId, extra) => ({ entry_id: entryId, project_id: projectId, entry_date: today, recorded_at: new Date().toISOString(), ...extra });
  const bodies = [
    ['Project Visit with a story', 2, common(ids.visit, other.project_id, { record_type: 'visit', visit_status: 'on_track', note: 'Tank crew on site.', latitude: -8.95, longitude: 160.75, story: { story_id: ids.story, title: 'Water at the meeting house', text: 'The tank filled in the first week.', consent_by: 'Check Elder' } })],
    // The app now asks for monthly numbers on a Business record. A visit that carries them comes
    // from a phone still on the earlier app, and must keep sending.
    ['Project Visit to a business with monthly numbers (earlier app)', 1, common(ids.monthly, business.project_id, { record_type: 'visit', visit_status: 'needs_attention', note: 'Seven workers today.', monthly: { month: lastMonth, workers: 7, hours: 210, money_in: 4200, money_out: 3100 } })],
    // recorded_by: saved on the phone under the admin's sign-in, sent from the employee's.
    ['People Served by name, a service', 1, common(ids.named, other.project_id, { record_type: 'served', recorded_by: adminId, served_mode: 'named', people: [P.mary, P.tom], activity_kind: 'service', note: 'Reading club at the meeting house.',
      people_new: [{ person_id: P.mary, first_name: 'Mary', family_name: `Check${stamp}`, age_group: 'child', consent_by: 'Agnes (mother)', consent_at: today }, { person_id: P.tom, first_name: 'Tom', family_name: `Check${stamp}`, age_group: 'adult', consent_by: 'Tom himself', consent_at: today }] })],
    // Business: wages, materials and other costs, with a new worker. The note is never stored.
    ['Business record with costs and wages', 1, common(ids.biz, business.project_id, { record_type: 'business', note: 'Should not be stored.', extra_note: 'Bought for the new drying racks.', amount: 1,
      materials: [{ material_id: uuid(), item: 'Roofing iron sheets', quantity: 40, unit_price: 120 }, { material_id: uuid(), item: 'Nails', quantity: 2.5, unit_price: 33.34 }],
      wages: [{ wage_id: uuid(), worker_id: P.worker, hours: 16, amount: 400 }],
      workers_new: [{ worker_id: P.worker, full_name: `John Check${stamp}` }] })],
    ['Business record with monthly numbers only', 1, common(ids.bizMonthly, business.project_id, { record_type: 'business', monthly: { month: twoMonthsAgo, workers: 5, hours: 150, money_in: 3000, money_out: 2500 } })],
    // recorded_by: an id that is no staff row, so the session is used.
    ['People Served by headcount, a service', 1, common(ids.headcount, other.project_id, { record_type: 'served', recorded_by: 99999999, served_mode: 'headcount', headcount: 18, activity_kind: 'service', note: 'Hygiene talk.' })],
    ['People Served, school fees', 1, common(ids.fees, school.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 30, activity_kind: 'funded', spending_type: 'school_fees', amount: 1850 })],
    ['People Served by name, school supplies (person already saved)', 1, common(ids.supplies, school.project_id, { record_type: 'served', served_mode: 'named', people: [P.mary], activity_kind: 'funded', spending_type: 'school_supplies', amount: 250.5 })],
    ['Report from the old app (no record_type)', 1, common(ids.old, other.project_id, { entry_type: 'people_served', people_served: 5, note: 'Old app report.' })],
  ];
  const before = await snapshot();
  const totals0 = await results.headline();
  const spend0 = await results.spending();
  let expectedRows = 0;
  for (const [name, rows, body] of bodies) {
    const first = await phone.post('/field/api/entries', { json: body });
    check(`${name}: first send 201`, first.status === 201 && first.json.duplicate === false && first.json.entry_id === body.entry_id, `status ${first.status} ${first.text.slice(0, 200)}`);
    expectedRows += rows;
    const mid = await snapshot();
    const second = await phone.post('/field/api/entries', { json: body });
    const after = await snapshot();
    check(`${name}: second send 200 duplicate, nothing added`, second.status === 200 && second.json.duplicate === true && JSON.stringify(mid) === JSON.stringify(after), `status ${second.status}`);
  }
  const afterAll = await snapshot();
  check(`field_entries grew by exactly ${expectedRows} rows`, afterAll.field_entries - before.field_entries === expectedRows, `grew ${afterAll.field_entries - before.field_entries}`);
  check('people +2, workers +1, entry_people +3, materials +2, wages +1', afterAll.people - before.people === 2 && afterAll.workers - before.workers === 1 && afterAll.entry_people - before.entry_people === 3 && afterAll.entry_materials - before.entry_materials === 2 && afterAll.entry_wages - before.entry_wages === 1);

  const row = async (id) => db('field_entries').where({ entry_id: id }).first();
  const named = await row(ids.named);
  check('a People Served service by name stores the count and no money', named.amount === null && named.activity_kind === 'service' && named.people_served === 2);
  check('recorded_by is the phone stamp when it is a real staff id; sent_by is the session', named.recorded_by === adminId && named.sent_by === empId);
  const biz = await row(ids.biz);
  check('Business: server adds up the total (4,883.35 + 400) and ignores the amount sent', Number(biz.amount) === 5283.35 && biz.spending_type === null, `amount ${biz.amount}`);
  check('Business with costs only: record_type business, feeds no public figure, no people, no public note', biz.record_type === 'business' && biz.entry_type === 'visit' && biz.people_served === null && biz.note === null && biz.extra_note === 'Bought for the new drying racks.' && biz.activity_kind === null);
  const bizMonthly = await row(ids.bizMonthly);
  check('Business with monthly numbers is stored as business_metrics, with no money spent', bizMonthly.record_type === 'business' && bizMonthly.entry_type === 'business_metrics' && bizMonthly.employees === 5 && Number(bizMonthly.monthly_costs) === 2500 && bizMonthly.amount === null && bizMonthly.visit_status === null);
  const head = await row(ids.headcount);
  check('recorded_by falls back to the session for an unknown id', head.recorded_by === empId && head.sent_by === empId && head.people_served === 18 && head.amount === null);
  const monthly = await row(ids.monthly);
  check('monthly numbers are stored as business_metrics with their month', monthly.entry_type === 'business_metrics' && monthly.employees === 7 && Number(monthly.monthly_revenue) === 4200 && String(monthly.business_month).length > 0 && monthly.visit_status === 'needs_attention');
  const story = await row(ids.story);
  check('the story is its own pending row tied to the visit', Boolean(story) && story.entry_type === 'story' && story.parent_entry_id === ids.visit && story.review_status === 'pending' && story.sent_by === empId);
  const fees = await row(ids.fees);
  check('school fees set tuition_paid', Number(fees.tuition_paid) === 1850 && fees.spending_type === 'school_fees');
  const old = await row(ids.old);
  check('old-app report is saved with sent_by', old.entry_type === 'people_served' && old.sent_by === empId && old.record_type == null);
  check('every new row waits as pending', await count('field_entries', { sent_by: empId, review_status: 'pending' }) === expectedRows);

  console.log('\nRefused data');
  res = await phone.post('/field/api/entries', { json: common(uuid(), other.project_id, { record_type: 'visit', visit_status: 'on_track', note: '' }) });
  check('a visit with no update is 400 with a plain sentence', res.status === 400 && Array.isArray(res.json.errors) && res.json.errors.includes('Write a short update about the visit.'), res.text.slice(0, 160));
  res = await phone.post('/field/api/entries', { json: common(uuid(), other.project_id, { record_type: 'served', served_mode: 'named', people: [uuid()], activity_kind: 'service', note: 'x' }) });
  check('an unknown person is 400 and saves nothing', res.status === 400 && (await snapshot()).field_entries === afterAll.field_entries, res.text.slice(0, 160));
  res = await phone.get('/field/api/people');
  check('people list has the two new names and no consent details', res.status === 200 && res.json.filter((p) => p.family_name === `Check${stamp}`).length === 2 && res.json.every((p) => !('consent_given_by' in p)));
  res = await phone.get('/field/api/workers');
  check('workers list has the new worker', res.status === 200 && res.json.some((w) => w.worker_id === P.worker));

  console.log('\nPhoto and receipt');
  const jpeg = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 30, g: 110, b: 120 } } }).jpeg().toBuffer();
  const photoId = uuid();
  const receiptId = uuid();
  const put = (id, query) => phone.request('PUT', `/field/api/photos/${id}?${query}`, { body: jpeg, headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(jpeg.length) } });
  res = await put(uuid(), `entry_id=${uuid()}&kind=photo`);
  check('a photo for a report the server lacks is 404', res.status === 404);
  res = await put(uuid(), `entry_id=${ids.biz}&kind=video`);
  check('an unknown kind is 400', res.status === 400);
  res = await put(photoId, `entry_id=${ids.biz}&kind=photo&shows_people=1&consent_by=Agnes&children=0`);
  check('photo: first send 201', res.status === 201, `status ${res.status} ${res.text.slice(0, 120)}`);
  res = await put(photoId, `entry_id=${ids.biz}&kind=photo&shows_people=1&consent_by=Agnes&children=0`);
  check('photo: second send 200 duplicate', res.status === 200 && res.json.duplicate === true);
  res = await put(receiptId, `entry_id=${ids.biz}&kind=receipt&shows_people=1&consent_by=Nobody`);
  check('receipt: first send 201', res.status === 201, `status ${res.status}`);
  res = await put(receiptId, `entry_id=${ids.biz}&kind=receipt`);
  check('receipt: second send 200 duplicate', res.status === 200 && res.json.duplicate === true);
  const photos = await db('field_photos').where({ entry_id: ids.biz }).select('photo_id', 'kind', 'shows_people', 'uploaded_by');
  const receipt = photos.find((p) => p.photo_id === receiptId);
  check('two photo rows: one photo, one receipt that shows no people', photos.length === 2 && receipt && receipt.kind === 'receipt' && receipt.shows_people === false && photos.find((p) => p.photo_id === photoId).kind === 'photo');
  check('the receipt has no consent row; the photo has one', await count('media_consent_events', { target_key: `field:${receiptId}` }) === 0 && await count('media_consent_events', { target_key: `field:${photoId}` }) === 1);

  console.log('\nAudit rows');
  check(`one field_entry_uploaded row per saved row (${expectedRows})`, await count('staff_audit_events', { action: 'field_entry_uploaded', staff_user_id: empId }) === expectedRows);
  check('two field_entry_photo_uploaded rows', await count('staff_audit_events', { action: 'field_entry_photo_uploaded', staff_user_id: empId }) === 2);
  const upload = await db('staff_audit_events').where({ action: 'field_entry_uploaded', target_key: ids.named }).first();
  check('the audit row says who recorded it', Boolean(upload) && upload.details && upload.details.recorded_by === adminId);
  const bizUpload = await db('staff_audit_events').where({ action: 'field_entry_uploaded', target_key: ids.biz }).first();
  check('the audit row for a Business record names its record type', Boolean(bizUpload) && bizUpload.details.record_type === 'business');
  res = await admin.get('/admin/security/audit');
  check('Audit Log page shows the new actions in words', res.status === 200 && /Sent a field report/.test(res.text), `status ${res.status}`);

  console.log('\nReview Queue and public totals');
  const totals1 = await results.headline();
  const spend1 = await results.spending();
  check('nothing public moves while the records are pending', JSON.stringify({ ...totals0, asOf: 0 }) === JSON.stringify({ ...totals1, asOf: 0 }) && JSON.stringify(spend0) === JSON.stringify(spend1));
  res = await admin.get('/admin/review');
  check('Review Queue opens and lists the new records', res.status === 200 && res.text.includes(ids.named) && /headcount/i.test(res.text), `status ${res.status}`);
  check('Review Queue shows names to an admin', res.text.includes(`Check${stamp}`));
  check('Business records wait in the Review Queue under their own label, with their cost rows', res.text.includes(`/admin/review/${ids.biz}/approve`) && res.text.includes(`/admin/review/${ids.bizMonthly}/approve`) && /<span>Business · /.test(res.text) && res.text.includes('Materials and other costs') && res.text.includes('Roofing iron sheets'));
  check('a Business record is pending until reviewed', (await row(ids.biz)).review_status === 'pending' && (await row(ids.bizMonthly)).review_status === 'pending');
  res = await admin.post(`/admin/review/${ids.named}/approve`, { form: {} });
  check('approving without _csrf is refused', res.status === 403 && (await row(ids.named)).review_status === 'pending');
  // Left pending on purpose: the headcount record (18 people) and school supplies (250.50).
  const acct0 = await accountability.dashboard({ year: null, pillarId: null }, []);
  for (const id of [ids.named, ids.fees, ids.monthly, ids.old, ids.biz, ids.bizMonthly]) {
    res = await admin.post(`/admin/review/${id}/approve`, { form: { _csrf: csrf } });
    if (res.status !== 302) check(`approve ${id}`, false, `status ${res.status}`);
  }
  check('audit: six field_entry_approve rows by the admin', await db('staff_audit_events').where({ action: 'field_entry_approve', staff_user_id: adminId }).whereIn('target_key', [ids.named, ids.fees, ids.monthly, ids.old, ids.biz, ids.bizMonthly]).count('* as n').first().then((r) => Number(r.n) === 6));
  const totals2 = await results.headline();
  const spend2 = await results.spending();
  check('Accountability people served +37 (2 + 30 + 5): the approved Business records add nothing', (await accountability.dashboard({ year: null, pillarId: null }, [])).peopleServed - acct0.peopleServed === 37);
  check('people served +37: 2 named + 30 + 5 by headcount; the pending 18 and the Business records are not counted', totals2.peopleServed - totals0.peopleServed === 37 && totals2.peopleNamed - totals0.peopleNamed === 2 && totals2.peopleHeadcount - totals0.peopleHeadcount === 35, `moved ${totals2.peopleServed - totals0.peopleServed}`);
  check('spending (staff pages): fees +1,850, Business materials +4,883.35, Business wages +400, supplies unchanged (pending)', Math.abs(spend2.schoolFees - spend0.schoolFees - 1850) < 0.005 && Math.abs(spend2.rawMaterials - spend0.rawMaterials - 4883.35) < 0.005 && Math.abs(spend2.wages - spend0.wages - 400) < 0.005 && spend2.schoolSupplies === spend0.schoolSupplies, JSON.stringify(spend2));
  check('tuition paid moved with the approved school fees', totals2.tuitionPaidUsd > totals0.tuitionPaidUsd);
  res = await admin.post(`/admin/review/${ids.supplies}/approve`, { form: { _csrf: csrf } });
  const totals3 = await results.headline();
  check('a person on two approved records is counted once', totals3.peopleNamed === totals2.peopleNamed && (await results.spending()).schoolSupplies - spend0.schoolSupplies === 250.5);
  for (const page of ['/', '/impact-map', '/accountability']) {
    res = await new Client().get(page);
    check(`public page ${page} answers 200 after approval`, res.status === 200, `status ${res.status}`);
  }

  console.log('\nProblems found in review');
  const editorRow = await db('staff_users').where({ email: editorEmail }).first();
  const served = (extra) => common(uuid(), other.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 3, activity_kind: 'service', note: 'Review check.', ...extra });
  const bizRecord = (extra) => common(uuid(), business.project_id, { record_type: 'business', ...extra });
  const send = (body) => phone.post('/field/api/entries', { json: body });

  // A second field account on its own phone.
  const otherEmail = `check-field2-${stamp}@example.test`;
  await db('staff_users').insert({ email: otherEmail, full_name: 'Check Field Two', password_hash: hash, role: 'employee' });
  const phoneB = new Client();
  await phoneB.post('/field/login', { form: { email: otherEmail, password: PASSWORD }, headers: fromAddress() });
  const putAs = (client, id, query) => client.request('PUT', `/field/api/photos/${id}?${query}`, { body: jpeg, headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(jpeg.length) } });
  let n0 = await count('field_photos');
  res = await putAs(phoneB, uuid(), `entry_id=${ids.headcount}&kind=receipt`);
  check('another account cannot add a receipt to this report: 400, nothing saved', res.status === 400 && Array.isArray(res.json.errors) && await count('field_photos') === n0, `status ${res.status}`);
  res = await put(uuid(), `entry_id=${ids.biz}&kind=receipt`);
  check('no photo is added after the office reviewed the report: 400', res.status === 400 && await count('field_photos') === n0, `status ${res.status}`);
  res = await put(photoId, `entry_id=${ids.biz}&kind=photo`);
  check('a photo the server already has still answers 200 duplicate after review', res.status === 200 && res.json.duplicate === true);

  // Names added on a repeat send are audited, with counts only.
  const ghost = { person_id: uuid(), first_name: 'Ghost', family_name: `Check${stamp}`, age_group: 'adult', consent_by: 'Ghost', consent_at: today };
  res = await send({ entry_id: ids.headcount, record_type: 'served', people_new: [ghost] });
  const namesAudit = await db('staff_audit_events').where({ action: 'field_names_added', target_key: ids.headcount });
  check('a repeat send that adds a person writes one audit row with counts, no names', res.status === 200 && namesAudit.length === 1 && namesAudit[0].details.people_added === 1 && !JSON.stringify(namesAudit[0].details).includes('Ghost'));
  for (let i = 0; i < 3; i += 1) await send({ entry_id: ids.headcount, record_type: 'served', people_new: [ghost] });
  check('a plain retry writes no more audit rows', await count('staff_audit_events', { action: 'field_names_added', target_key: ids.headcount }) === 1);
  const ghostNo = (await db('people').where({ person_id: ghost.person_id }).first()).person_no;
  const next = { ...ghost, person_id: uuid(), first_name: 'Next' };
  await send({ entry_id: ids.headcount, record_type: 'served', people_new: [next], entry_date: '2026-02-31' });
  const nextRow = await db('people').where({ person_id: next.person_id }).first();
  check('person numbers do not skip on repeats; a repeat with an impossible date still saves the person', Boolean(nextRow) && nextRow.person_no === ghostNo + 1, `numbers ${ghostNo} then ${nextRow && nextRow.person_no}`);
  await db('people').where({ person_id: next.person_id }).update({ removed_at: new Date() });
  res = await phone.get('/field/api/people/removed');
  check('/field/api/people/removed lists IDs only of people taken off the list', res.status === 200 && Array.isArray(res.json) && res.json.includes(next.person_id) && res.json.every((x) => typeof x === 'string'));

  // recorded_by cannot name an office account.
  let body = served({ recorded_by: editorRow.staff_user_id });
  res = await send(body);
  check('recorded_by naming an editor falls back to the sender', res.status === 201 && (await row(body.entry_id)).recorded_by === empId);

  // Values the database would refuse are refused with a sentence, not a server error.
  const mat = (quantity, price) => ({ material_id: uuid(), item: 'x', quantity, unit_price: price });
  res = await send(bizRecord({ materials: [mat(0.004, 10)] }));
  check('a quantity that rounds to 0 is 400', res.status === 400 && Array.isArray(res.json.errors), `status ${res.status}`);
  res = await send(bizRecord({ wages: [{ wage_id: uuid(), worker_id: P.worker, hours: 0.004, amount: 5 }] }));
  check('hours that round to 0 are 400', res.status === 400, `status ${res.status}`);
  res = await send({ ...bizRecord({ materials: [mat(1, 1)] }), entry_date: '2026-02-31' });
  check('31 February is 400', res.status === 400, `status ${res.status}`);
  res = await send(common(uuid(), school.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 2, activity_kind: 'funded', spending_type: 'school_fees', amount: 0.004 }));
  check('an amount that rounds to 0 is 400', res.status === 400, `status ${res.status}`);
  body = served({ note: 'a\u0000b', recorded_at: '-100000-01-01T00:00:00.000Z' });
  res = await send(body);
  const cleaned = await row(body.entry_id);
  check('a NUL character and a nonsense saved time are cleaned, not a server error', res.status === 201 && cleaned.note === 'ab' && Math.abs(new Date(cleaned.recorded_at) - Date.now()) < 60000, `status ${res.status}`);

  // Totals: each line rounded, then added.
  body = bizRecord({ materials: [mat(0.5, 0.01), mat(0.5, 0.01), mat(0.5, 0.01)] });
  res = await send(body);
  check('three lines of 0.5 x 0.01 total 0.03, as the Review Queue adds them', res.status === 201 && Number((await row(body.entry_id)).amount) === 0.03, `amount ${(await row(body.entry_id) || {}).amount}`);

  // A row ID another report already uses.
  const shared = mat(2, 100);
  res = await send(bizRecord({ materials: [shared] }));
  body = bizRecord({ materials: [{ ...shared, quantity: 3 }] });
  n0 = await count('field_entries');
  res = await send(body);
  check('a materials row ID used by another report is 400 and saves nothing', res.status === 400 && await count('field_entries') === n0 && !(await row(body.entry_id)), `status ${res.status}`);
  body = common(uuid(), other.project_id, { record_type: 'visit', visit_status: 'on_track', note: 'Story clash.', story: { story_id: ids.visit, title: 'T', text: 'T' } });
  res = await send(body);
  check('a story ID that is another report is 400 and saves nothing', res.status === 400 && !(await row(body.entry_id)), `status ${res.status}`);

  // Business numbers: the newest month wins, not the newest visit.
  const older = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 3, 1)).toISOString().slice(0, 7);
  body = common(uuid(), business.project_id, { record_type: 'visit', visit_status: 'on_track', note: 'Late numbers for an older month.', monthly: { month: older, workers: 99, hours: 10, money_in: 1, money_out: 1 } });
  res = await send(body);
  await db('field_entries').where({ entry_id: ids.monthly }).update({ entry_date: new Date(Date.now() - 5 * 86400000) });
  await admin.post(`/admin/review/${body.entry_id}/approve`, { form: { _csrf: csrf } });
  const shown = (await results.businesses()).find((b) => b.project_id === business.project_id);
  check('an older month entered on a later visit does not replace the newer month', res.status === 201 && (await row(body.entry_id)).review_status === 'approved' && shown.employees === 7, `employees ${shown.employees}`);

  console.log('\nPlace in words (when GPS could not be read)');
  const placeWords = `Behind the clinic, Check${stamp}`;
  body = common(uuid(), other.project_id, { record_type: 'visit', visit_status: 'on_track', note: 'No GPS under the trees.', place_text: `  ${placeWords}  `, story: { story_id: uuid(), title: 'Place check', text: 'A story from the same visit.' } });
  const placeId = body.entry_id;
  const placeStoryId = body.story.story_id;
  res = await send(body);
  check('place_text is saved, trimmed', res.status === 201 && (await row(placeId)).place_text === placeWords, `status ${res.status}`);
  check('the story row does not carry the place', (await row(placeStoryId)).place_text === null);
  body = common(uuid(), other.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 4, activity_kind: 'service', note: 'Long place.', place_text: 'x'.repeat(300) });
  res = await send(body);
  check('a place longer than 200 characters is cut to 200', res.status === 201 && (await row(body.entry_id)).place_text.length === 200);
  check('a report with no place_text (an older app) still saves, with none', (await row(ids.visit)).place_text === null && (await row(ids.old)).place_text === null);
  res = await admin.get('/admin/review');
  check('the Review Queue shows the place beside the location', res.status === 200 && res.text.includes(`Place: ${placeWords}`));
  for (const id of [placeId, placeStoryId]) await admin.post(`/admin/review/${id}/approve`, { form: { _csrf: csrf } });
  let leaked = false;
  for (const page of ['/', '/impact-map', '/accountability', '/stories']) {
    res = await new Client().get(page);
    if (res.text.includes(placeWords)) leaked = true;
  }
  check('once approved, the place is on no public page', !leaked && (await row(placeId)).review_status === 'approved');

  console.log('\nTwo versions: a changed copy of a report the office already has');
  body = common(uuid(), other.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 18, activity_kind: 'service', note: 'First version.', place_text: 'Clinic' });
  const fixId = body.entry_id;
  await send(body);
  res = await send({ ...body, headcount: 20, note: 'Second version.' });
  check('a changed repeat is 200 duplicate, carries the office\'s copy, and changes nothing', res.status === 200 && res.json.duplicate === true && res.json.office && res.json.office.headcount === 18 && res.json.office.note === 'First version.' && res.json.office.entry_date === today && (await row(fixId)).people_served === 18 && (await row(fixId)).note === 'First version.', res.text.slice(0, 200));
  res = await phoneB.post('/field/api/entries', { json: body });
  check('another account gets no copy of the report', res.status === 200 && res.json.duplicate === true && !('office' in res.json));
  res = await send(common(ids.old, other.project_id, { entry_type: 'people_served', people_served: 5, note: 'Old app report.' }));
  check('an old-app report gets the plain duplicate answer', res.status === 200 && res.json.duplicate === true && !('office' in res.json));

  const correct = (client, entryId, json) => client.post(`/field/api/entries/${entryId}/corrections`, { json });
  const corrections = (where) => db('field_entry_corrections').where(where).orderBy('created_at');
  const fixA = uuid();
  n0 = await count('field_entry_corrections');
  res = await correct(new Client(), fixId, { correction_id: uuid(), fields: { note: 'x' } });
  check('signed out: a correction is 401', res.status === 401);
  res = await correct(phoneB, fixId, { correction_id: uuid(), fields: { note: 'x' } });
  check('another account cannot correct this report: 400', res.status === 400 && Array.isArray(res.json.errors), `status ${res.status}`);
  res = await correct(phone, uuid(), { correction_id: uuid(), fields: { note: 'x' } });
  check('a correction for a report the office lacks is 404', res.status === 404);
  const refused = [
    ['an item that cannot be corrected (the project)', { project_id: school.project_id }],
    ['an item that does not fit this record (a visit status on People Served)', { visit_status: 'complete' }],
    ['a headcount of 0', { headcount: 0 }],
    ['an emptied note where one is needed', { note: '  ' }],
    ['31 February', { entry_date: '2026-02-31' }],
    ['no items at all', {}],
  ];
  for (const [name, fields] of refused) {
    res = await correct(phone, fixId, { correction_id: uuid(), fields });
    check(`refused with a sentence: ${name}`, res.status === 400 && Array.isArray(res.json.errors) && res.json.errors.length > 0, `status ${res.status}`);
  }
  res = await correct(phone, fixId, { correction_id: 'not-an-id', fields: { note: 'x' } });
  check('a correction with no valid ID is 400; nothing was saved so far', res.status === 400 && await count('field_entry_corrections') === n0);
  res = await correct(phone, fixId, { correction_id: fixA, fields: { headcount: 20, note: '  Second version.  ', place_text: '' } });
  let saved = await corrections({ correction_id: fixA });
  check('a correction is 201 and waits as pending, cleaned', res.status === 201 && res.json.duplicate === false && saved.length === 1 && saved[0].status === 'pending' && saved[0].sent_by === empId && saved[0].fields.note === 'Second version.' && saved[0].fields.headcount === 20 && saved[0].decided_by === null);
  check('the report itself is not changed by a correction', (await row(fixId)).people_served === 18 && (await row(fixId)).note === 'First version.' && (await row(fixId)).place_text === 'Clinic');
  res = await correct(phone, fixId, { correction_id: fixA, fields: { headcount: 99 } });
  check('the same correction again is 200 duplicate and adds nothing', res.status === 200 && res.json.duplicate === true && (await corrections({ entry_id: fixId })).length === 1 && (await corrections({ correction_id: fixA }))[0].fields.headcount === 20);
  const sentAudit = await db('staff_audit_events').where({ action: 'field_entry_correction_uploaded', target_key: fixId });
  check('audit: one row for the correction, naming the items but not their text', sentAudit.length === 1 && sentAudit[0].staff_user_id === empId && sentAudit[0].details.fields.includes('note') && !JSON.stringify(sentAudit[0].details).includes('Second version'));

  res = await admin.get('/admin/review');
  check('the Review Queue shows the correction beside the report, with Accept and Dismiss', res.status === 200 && res.text.includes('Correction from the phone') && res.text.includes(`/admin/review/corrections/${fixA}/accept`) && res.text.includes(`/admin/review/corrections/${fixA}/dismiss`) && res.text.includes('Second version.'));
  res = await new Client().post(`/admin/review/corrections/${fixA}/accept`, { form: { _csrf: csrf } });
  check('accepting while signed out does nothing', res.status !== 200 && (await corrections({ correction_id: fixA }))[0].status === 'pending' && (await row(fixId)).people_served === 18, `status ${res.status}`);
  res = await admin.post(`/admin/review/corrections/${fixA}/accept`, { form: {} });
  check('accepting without _csrf is refused', res.status === 403 && (await corrections({ correction_id: fixA }))[0].status === 'pending');
  res = await admin.post(`/admin/review/corrections/${fixA}/accept`, { form: { _csrf: csrf, status: 'pending' } });
  saved = await corrections({ correction_id: fixA });
  const fixed = await row(fixId);
  check('Accept writes the items to the report and marks the correction accepted', res.status === 302 && /notice=correction_accepted/.test(res.headers.location || '') && fixed.people_served === 20 && fixed.note === 'Second version.' && fixed.place_text === null && fixed.review_status === 'pending' && saved[0].status === 'accepted' && saved[0].decided_by === adminId && Boolean(saved[0].decided_at), `status ${res.status} ${res.headers.location || ''}`);
  const acceptAudit = await db('staff_audit_events').where({ action: 'field_entry_correction_accept', target_key: fixId });
  check('audit: the accept row keeps before and after', acceptAudit.length === 1 && acceptAudit[0].staff_user_id === adminId && acceptAudit[0].details.before.people_served === 18 && acceptAudit[0].details.after.people_served === 20 && acceptAudit[0].details.before.note === 'First version.' && acceptAudit[0].details.before.place_text === 'Clinic' && acceptAudit[0].details.after.place_text === null);
  res = await admin.post(`/admin/review/corrections/${fixA}/accept`, { form: { _csrf: csrf } });
  check('a correction is decided once: a second Accept changes nothing', res.status === 302 && /notice=correction_gone/.test(res.headers.location || '') && await count('staff_audit_events', { action: 'field_entry_correction_accept', target_key: fixId }) === 1);

  const fixB = uuid();
  await correct(phone, fixId, { correction_id: fixB, fields: { entry_date: '2026-01-15' } });
  res = await admin.post(`/admin/review/corrections/${fixB}/dismiss`, { form: { _csrf: csrf } });
  check('Dismiss leaves the report as it was and is audited', res.status === 302 && /notice=correction_dismissed/.test(res.headers.location || '') && (await corrections({ correction_id: fixB }))[0].status === 'dismissed' && (await db('field_entries').where({ entry_id: fixId }).first(db.raw("to_char(entry_date, 'YYYY-MM-DD') as day"))).day === today && await count('staff_audit_events', { action: 'field_entry_correction_dismiss', target_key: fixId }) === 1);

  // A correction on a report that is already approved sits on the Approved tab.
  const fixC = uuid();
  res = await correct(phone, ids.fees, { correction_id: fixC, fields: { amount: 1900 } });
  const approvedTab = await admin.get('/admin/review?status=approved');
  const pendingTab = await admin.get('/admin/review');
  check('a correction to an approved report shows on the Approved tab, and the tab says so', res.status === 201 && approvedTab.text.includes(`/admin/review/corrections/${fixC}/accept`) && /Approved · 1 correction/.test(pendingTab.text) && !pendingTab.text.includes(fixC));
  res = await admin.post(`/admin/review/corrections/${fixC}/accept`, { form: { _csrf: csrf, status: 'approved' } });
  const feesNow = await row(ids.fees);
  check('accepting it changes the amount and tuition paid; the report stays approved', /status=approved/.test(res.headers.location || '') && Number(feesNow.amount) === 1900 && Number(feesNow.tuition_paid) === 1900 && feesNow.review_status === 'approved');
  const fixD = uuid();
  await correct(phone, ids.monthly, { correction_id: fixD, fields: { monthly: { month: lastMonth, workers: 8, hours: 220, money_in: 4300, money_out: 3100 }, visit_status: 'on_track' } });
  await admin.post(`/admin/review/corrections/${fixD}/accept`, { form: { _csrf: csrf } });
  const monthlyNow = await row(ids.monthly);
  check('monthly numbers and status are corrected together', monthlyNow.employees === 8 && monthlyNow.hours_worked === 220 && Number(monthlyNow.monthly_revenue) === 4300 && monthlyNow.visit_status === 'on_track' && monthlyNow.entry_type === 'business_metrics');

  // The report changed after the correction was sent, so it no longer fits.
  body = common(uuid(), other.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 6, activity_kind: 'service', note: 'Misfit check.' });
  await send(body);
  const fixE = uuid();
  await correct(phone, body.entry_id, { correction_id: fixE, fields: { headcount: 7 } });
  await db('field_entries').where({ entry_id: body.entry_id }).update({ served_mode: 'named' });
  res = await admin.post(`/admin/review/corrections/${fixE}/accept`, { form: { _csrf: csrf } });
  check('a correction that no longer fits the report is not applied and stays waiting', /notice=correction_misfit/.test(res.headers.location || '') && (await row(body.entry_id)).people_served === 6 && (await corrections({ correction_id: fixE }))[0].status === 'pending');
  await db('field_entries').where({ entry_id: body.entry_id }).update({ served_mode: 'headcount' });
  for (let i = 0; i < 4; i += 1) await correct(phone, body.entry_id, { correction_id: uuid(), fields: { headcount: 8 + i } });
  res = await correct(phone, body.entry_id, { correction_id: uuid(), fields: { headcount: 50 } });
  check('at most five corrections wait on one report', res.status === 400 && (await corrections({ entry_id: body.entry_id, status: 'pending' })).length === 5);
  res = await admin.get('/admin/security/audit');
  check('Audit Log shows the correction actions in words', res.status === 200 && /Accepted a correction to a field report/.test(res.text) && /Sent a correction to a field report/.test(res.text));

  console.log('\nBusiness records');
  const totalsB0 = await results.headline();
  const acctB0 = await accountability.dashboard({ year: null, pillarId: null }, []);
  const mapB0 = (await results.mapPlaces()).map((p) => [p.project_id, Number(p.people_served || 0)]);
  n0 = await snapshot();
  res = await send(common(uuid(), other.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 3, activity_kind: 'funded', note: 'Roof.', materials: [mat(2, 50)] }));
  check('People Served with materials is refused; off a business the sentence does not point to a Business record', res.status === 400 && res.json.errors.includes('On this project, People Served can only record a service.'), res.text.slice(0, 200));
  res = await send(common(uuid(), business.project_id, { record_type: 'served', served_mode: 'headcount', headcount: 3, activity_kind: 'funded', note: 'Pay.', wages: [{ wage_id: uuid(), worker_id: P.worker, hours: 4, amount: 80 }] }));
  check('People Served with wages is refused on a business, pointing to a Business record', res.status === 400 && res.json.errors.some((e) => /Business record/.test(e)), res.text.slice(0, 200));
  res = await send(bizRecord({ materials: [mat(1, 1)], project_id: other.project_id }));
  check('a Business record on a project that is not a business is refused', res.status === 400 && res.json.errors.includes('A business record is only for a business project.'));
  res = await send(bizRecord({}));
  check('an empty Business record is refused', res.status === 400 && res.json.errors.includes('Add the monthly numbers or at least one cost.'));
  check('nothing was saved by the refused records', JSON.stringify(n0) === JSON.stringify(await snapshot()));
  body = served({ wages: [{ wage_id: uuid(), worker_id: P.worker, hours: 4, amount: 80 }], materials: [mat(1, 9)] });
  res = await send(body);
  check('wages and materials sent with a People Served service are never stored', res.status === 201 && await count('entry_wages', { entry_id: body.entry_id }) === 0 && await count('entry_materials', { entry_id: body.entry_id }) === 0 && (await row(body.entry_id)).amount === null);

  // Saved on a phone with no signal, sent later; the first answer is lost, so the phone sends it again and again.
  const offlineWorker = uuid();
  const offline = bizRecord({ recorded_by: empId, extra_note: 'Paid on market day.', monthly: { month: lastMonth, workers: 2, hours: 40, money_in: 900, money_out: 700 },
    materials: [mat(10, 12.5)], wages: [{ wage_id: uuid(), worker_id: offlineWorker, hours: 8, amount: 120 }], workers_new: [{ worker_id: offlineWorker, full_name: `Offline Check${stamp}` }],
    recorded_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString() });
  n0 = await snapshot();
  res = await send(offline);
  const firstStatus = res.status;
  const afterFirst = await snapshot();
  for (let i = 0; i < 3; i += 1) res = await send(offline);
  const afterRepeats = await snapshot();
  check('an offline Business record sent four times: one row, its rows and worker once, then duplicates', firstStatus === 201 && res.status === 200 && res.json.duplicate === true && afterFirst.field_entries - n0.field_entries === 1 && afterFirst.entry_materials - n0.entry_materials === 1 && afterFirst.entry_wages - n0.entry_wages === 1 && afterFirst.workers - n0.workers === 1 && JSON.stringify(afterFirst) === JSON.stringify(afterRepeats));
  check('the repeat answer carries the office copy, the same as the phone holds', res.json.office && res.json.office.record_type === 'business' && res.json.office.monthly && res.json.office.monthly.workers === 2 && res.json.office.materials.length === 1 && res.json.office.wages.length === 1 && res.json.office.amount === 245 && res.json.office.note === '' && !('visit_status' in res.json.office) && !('headcount' in res.json.office));
  const offRow = await row(offline.entry_id);
  check('it waits as pending, stored as business_metrics with its costs', offRow.review_status === 'pending' && offRow.record_type === 'business' && offRow.entry_type === 'business_metrics' && Number(offRow.amount) === 245);
  res = await admin.get(`/admin/review?entry=${offline.entry_id}`);
  check('the Review Queue shows it alone, labelled Business, with the monthly numbers and the total', res.status === 200 && /<span>Business · /.test(res.text) && res.text.includes('Numbers for') && res.text.includes('Total spent (SBD)') && res.text.includes(`Offline Check${stamp}`));

  // Two versions on a Business record: the phone changed it after the answer was lost.
  res = await send({ ...offline, extra_note: 'Paid on market day, Saturday.', monthly: { ...offline.monthly, workers: 3 } });
  check('a changed repeat of a Business record changes nothing and returns the office copy', res.status === 200 && res.json.office && res.json.office.monthly.workers === 2 && (await row(offline.entry_id)).employees === 2);
  res = await correct(phone, offline.entry_id, { correction_id: uuid(), fields: { note: 'A public note' } });
  check('a correction cannot add a public note to a Business record', res.status === 400);
  res = await correct(phone, offline.entry_id, { correction_id: uuid(), fields: { headcount: 4 } });
  check('a correction cannot add a headcount to a Business record', res.status === 400);
  const fixBiz = uuid();
  res = await correct(phone, offline.entry_id, { correction_id: fixBiz, fields: { extra_note: 'Paid on market day, Saturday.', monthly: { ...offline.monthly, workers: 3 } } });
  check('a correction to its monthly numbers and other notes waits as pending', res.status === 201 && (await corrections({ correction_id: fixBiz }))[0].status === 'pending' && (await row(offline.entry_id)).employees === 2);
  res = await admin.get(`/admin/review?entry=${offline.entry_id}`);
  check('the Review Queue shows the correction on the Business record', res.text.includes(`/admin/review/corrections/${fixBiz}/accept`) && res.text.includes('Monthly numbers'));
  res = await admin.post(`/admin/review/corrections/${fixBiz}/accept`, { form: { _csrf: csrf } });
  const offFixed = await row(offline.entry_id);
  check('accepting it writes the monthly numbers and notes; the record stays a Business record', /correction_accepted/.test(res.headers.location || '') && offFixed.employees === 3 && offFixed.extra_note === 'Paid on market day, Saturday.' && offFixed.record_type === 'business' && offFixed.entry_type === 'business_metrics' && offFixed.note === null);

  // A People Served row saved with wages before Business records existed. Written here by hand,
  // the way the earlier server stored it; nothing changes it.
  const oldServed = uuid();
  await db('field_entries').insert({ entry_id: oldServed, project_id: other.project_id, record_type: 'served', entry_type: 'people_served', entry_date: today, note: 'Old roof job.', served_mode: 'headcount', people_served: 4, activity_kind: 'funded', amount: 300, review_status: 'pending', recorded_by: empId, sent_by: empId });
  await db('entry_wages').insert({ wage_id: uuid(), entry_id: oldServed, worker_id: P.worker, hours: 10, amount: 300 });
  res = await admin.get(`/admin/review?entry=${oldServed}`);
  check('an old People Served row with wages still opens in the Review Queue, as People served with its wages', res.status === 200 && /<span>People served · /.test(res.text) && res.text.includes('Wages paid (SBD)') && res.text.includes('Total spent (SBD)'));
  res = await send({ entry_id: oldServed, record_type: 'served' });
  check('and its office copy still lists the wages', res.status === 200 && res.json.office && res.json.office.wages.length === 1 && res.json.office.amount === 300);
  await db('field_entries').where({ entry_id: oldServed }).del();

  for (const id of [offline.entry_id]) await admin.post(`/admin/review/${id}/approve`, { form: { _csrf: csrf } });
  const totalsB1 = await results.headline();
  const acctB1 = await accountability.dashboard({ year: null, pillarId: null }, []);
  const mapB1 = (await results.mapPlaces()).map((p) => [p.project_id, Number(p.people_served || 0)]);
  const pick = (t) => ({ peopleServed: t.peopleServed, peopleNamed: t.peopleNamed, peopleHeadcount: t.peopleHeadcount });
  check('people-served totals are unchanged by Business records (home, Accountability, map)', JSON.stringify(pick(totalsB0)) === JSON.stringify(pick(totalsB1)) && acctB0.peopleServed === acctB1.peopleServed && JSON.stringify(mapB0) === JSON.stringify(mapB1), `${JSON.stringify(pick(totalsB0))} ${JSON.stringify(pick(totalsB1))}`);

  // Reset password after the admin's own password check has gone stale.
  // Why: Moves the time of the last password check far into the past in every stored session, without waiting for it to age.
  await db.raw("UPDATE staff_sessions SET sess = jsonb_set(sess::jsonb, '{passwordConfirmedAt}', '1')::json");
  const stalePassword = crypto.randomBytes(18).toString('base64url');
  const hashBefore = (await db('staff_users').where({ staff_user_id: empId }).first()).password_hash;
  res = await admin.post(`/admin/users/${empId}/password`, { form: { _csrf: csrf, password: stalePassword, password_confirm: stalePassword }, headers: { Referer: `${BASE}/admin/users` } });
  const where = decodeURIComponent(res.headers.location || '');
  check('a reset with a stale password check goes to confirm, and will come back with a notice', res.status === 302 && where.startsWith('/admin/confirm-password') && where.includes('/admin/users?error=again'), where);
  res = await admin.post('/admin/confirm-password', { form: { _csrf: csrf, password: PASSWORD, next: '/admin/users?error=again' } });
  const back = res.headers.location || '';
  res = await admin.get(back);
  check('after confirming, Staff Accounts says nothing was changed', back === '/admin/users?error=again' && res.status === 200 && /Nothing was changed/.test(res.text) && (await db('staff_users').where({ staff_user_id: empId }).first()).password_hash === hashBefore && (await phone.get('/field/api/me')).status === 200);

  console.log('\nDeactivate and reactivate');
  res = await admin.post(`/admin/users/${empId}/deactivate`, { form: { _csrf: csrf }, headers: { Referer: `${BASE}/admin/users` } });
  check('admin deactivates the employee', res.status === 302 && /done=deactivated/.test(res.headers.location || ''), `status ${res.status} ${res.headers.location || ''}`);
  const beforeRefused = await snapshot();
  res = await phone.post('/field/api/entries', { json: common(uuid(), other.project_id, { record_type: 'visit', visit_status: 'on_track', note: 'Should not be saved.' }) });
  const afterRefused = await snapshot();
  check('the next send is 401 and saves nothing', res.status === 401 && res.json.error === 'Sign in to send reports.' && JSON.stringify(beforeRefused) === JSON.stringify(afterRefused), `status ${res.status}`);
  res = await new Client().post('/field/login', { form: { email: employeeEmail, password: PASSWORD }, headers: fromAddress() });
  check('a deactivated employee cannot sign in again', res.status === 401);
  res = await admin.post(`/admin/users/${empId}/reactivate`, { form: { _csrf: csrf } });
  check('admin reactivates the employee', res.status === 302 && /done=reactivated/.test(res.headers.location || ''));
  res = await phone.get('/field/api/me');
  check('the old sign-in on the phone is still refused', res.status === 401);
  const phone2 = new Client();
  res = await phone2.post('/field/login', { form: { email: employeeEmail, password: PASSWORD }, headers: fromAddress() });
  check('a new sign-in works after reactivation', res.status === 303 && phone2.cookies.has('srca.field'));

  console.log('\nAdmin ends one phone, resets the password');
  const live = await db('field_sessions').where({ staff_user_id: empId }).whereNull('revoked_at').first();
  res = await admin.get('/admin/sessions');
  check('Active sessions lists the phone', res.status === 200 && res.text.includes(`/admin/sessions/field/${live.field_session_id}/end`));
  res = await admin.post(`/admin/sessions/field/${live.field_session_id}/end`, { form: { _csrf: csrf } });
  check('"End this phone" signs that phone out and is audited', res.status === 302 && (await phone2.get('/field/api/me')).status === 401 && await count('staff_audit_events', { action: 'field_session_ended', staff_user_id: adminId }) === 1);
  const phone3 = new Client();
  await phone3.post('/field/login', { form: { email: employeeEmail, password: PASSWORD }, headers: fromAddress() });
  const NEW_PASSWORD = crypto.randomBytes(18).toString('base64url');
  res = await admin.post(`/admin/users/${empId}/password`, { form: { _csrf: csrf, password: NEW_PASSWORD, password_confirm: NEW_PASSWORD } });
  check('admin resets the employee password', res.status === 302 && /done=password/.test(res.headers.location || ''), `status ${res.status} ${res.headers.location || ''}`);
  check('the reset ends the phone; old password refused, new one accepted', (await phone3.get('/field/api/me')).status === 401
    && (await new Client().post('/field/login', { form: { email: employeeEmail, password: PASSWORD }, headers: fromAddress() })).status === 401
    && (await phone3.post('/field/login', { form: { email: employeeEmail, password: NEW_PASSWORD }, headers: fromAddress() })).status === 303);
  const resetAudit = await db('staff_audit_events').where({ action: 'staff_password_reset', staff_user_id: adminId }).first();
  check('audit: staff_password_reset, with no password in it', Boolean(resetAudit) && !JSON.stringify(resetAudit).includes(NEW_PASSWORD));
  res = await phone3.post('/field/logout');
  check('sign out answers 204 and ends the sign-in; safe to repeat', res.status === 204 && (await phone3.get('/field/api/me')).status === 401 && (await phone3.post('/field/logout')).status === 204);

  console.log('\nWho can sign in where');
  const editorPhone = new Client();
  res = await editorPhone.post('/field/login', { form: { email: editorEmail, password: PASSWORD }, headers: fromAddress() });
  const wrongTry = await new Client().post('/field/login', { form: { email: editorEmail, password: `${PASSWORD}x` }, headers: fromAddress() });
  // The page repeats the email typed, so compare only the sentence.
  const said = (r) => (r.text.match(/Those sign-in details[^<]*/) || [''])[0];
  check('an editor cannot use /field/login: 401, no cookie, the same answer as a wrong password', res.status === 401 && wrongTry.status === 401 && !editorPhone.cookies.has('srca.field') && said(res) !== '' && said(res) === said(wrongTry) && !/cannot use the field app/.test(res.text), `status ${res.status}`);
  check('audit keeps the real reason (field_role) for the admin', await db('staff_audit_events').where({ action: 'sign_in_failed' }).whereRaw("details->>'reason' = 'field_role'").count('* as n').first().then((r) => Number(r.n) >= 1));

  console.log('\nA locked account gives nothing away');
  const lockedEmail = `check-locked-${stamp}@example.test`;
  const [{ staff_user_id: lockedId }] = await db('staff_users').insert({ email: lockedEmail, full_name: 'Check Locked', password_hash: hash, role: 'employee' }).returning('staff_user_id');
  for (let i = 0; i < 10; i += 1) await new Client().post('/field/login', { form: { email: lockedEmail, password: `${PASSWORD}x` }, headers: fromAddress() });
  check('ten wrong passwords lock the account', new Date((await db('staff_users').where({ staff_user_id: lockedId }).first()).locked_until) > new Date());
  const lockedWrong = await new Client().post('/field/login', { form: { email: lockedEmail, password: `${PASSWORD}x` }, headers: fromAddress() });
  const lockedPhone = new Client();
  const lockedRight = await lockedPhone.post('/field/login', { form: { email: lockedEmail, password: PASSWORD }, headers: fromAddress() });
  check('while locked, the right password gets the same 401 as a wrong one and no cookie', lockedRight.status === 401 && lockedWrong.status === 401 && said(lockedRight) === said(lockedWrong) && said(lockedRight) === said(wrongTry) && !lockedPhone.cookies.has('srca.field'), `status ${lockedRight.status}`);
  check('audit says locked', await db('staff_audit_events').where({ action: 'sign_in_failed', staff_user_id: lockedId }).whereRaw("details->>'reason' = 'locked'").count('* as n').first().then((r) => Number(r.n) === 2));
  // End the lock by hand, so the script does not wait for it to run out.
  await db('staff_users').where({ staff_user_id: lockedId }).update({ locked_until: new Date(Date.now() - 1000) });
  check('once the lock has ended the right password signs in', (await lockedPhone.post('/field/login', { form: { email: lockedEmail, password: PASSWORD }, headers: fromAddress() })).status === 303);
  const adminPhone = new Client();
  res = await adminPhone.post('/field/login', { form: { email: adminEmail, password: PASSWORD }, headers: fromAddress() });
  check('an admin can use /field/login with email and password', res.status === 303);
  const browser = new Client();
  res = await browser.post('/login', { form: { email: employeeEmail, password: NEW_PASSWORD, totp_code: '123456' }, headers: fromAddress() });
  check('an employee at /login gets 403 and the field-app line', res.status === 403 && /field app only/.test(res.text), `status ${res.status}`);
  res = await browser.get('/admin');
  check('and has no admin session: /admin sends them to /login', res.status >= 300 && res.status < 400 && /\/login/.test(res.headers.location || ''), `status ${res.status}`);
  res = await browser.get('/admin/users');
  check('and cannot open Staff Accounts', res.status !== 200);

  console.log('\nLinks');
  res = await new Client().get('/signin');
  check('GET /signin redirects to /login', res.status === 302 && res.headers.location === '/login');
  res = await new Client().get('/login');
  check('GET /login has both field app links', res.status === 200 && res.text.includes('href="/field/app.apk"') && res.text.includes('href="/field/"'));
  res = await new Client().get('/field/app.apk');
  if (fs.existsSync(path.join(__dirname, '..', 'public', 'field', 'app.apk'))) {
    check('GET /field/app.apk sends the Android file as a download', res.status === 200 && res.headers['content-type'] === 'application/vnd.android.package-archive' && res.headers['content-disposition'] === 'attachment; filename="SRC-Field.apk"');
  } else {
    check('GET /field/app.apk redirects to /field/ while the file is absent', res.status === 302 && res.headers.location === '/field/', `status ${res.status}`);
  }
  res = await new Client().get('/field/');
  check('GET /field/ answers 200', res.status === 200);
}

main()
  .catch((error) => { failures.push('script error'); console.error(`\nStopped: ${error.stack || error.message}`); })
  .finally(async () => {
    await db.destroy();
    console.log(`\n${passed} passed, ${failures.length} failed`);
    if (failures.length) { console.log(failures.map((f) => `  - ${f}`).join('\n')); process.exitCode = 1; }
  });
