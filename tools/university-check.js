// End-to-end check of the university board against a running local server:
// a team applies on the public form, two reviewers score, an admin approves,
// adds milestones, and funding is released only after a progress report.
// It signs in over HTTP and reads the database to see what was really saved.
//
//   1. Start the app on this computer against a throwaway database
//      (migrated to latest and seeded). Restart it before each run: the
//      public form allows 5 posts per 15 minutes and this script uses 5.
//   2. Run, with the same DATABASE_URL and MFA_ENCRYPTION_KEY as the app:
//        BASE_URL=http://localhost:3000 node tools/university-check.js
//
// It adds test accounts and records and leaves them there, so it refuses to
// run unless DATABASE_URL and BASE_URL point at this computer.
require('dotenv').config({ quiet: true });
const crypto = require('node:crypto');

const local = (url) => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname); } catch { return false; } };
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
if (!local(process.env.DATABASE_URL || '') || !local(BASE)) {
  console.error('Refusing to run: DATABASE_URL and BASE_URL must both be on this computer (localhost).');
  process.exit(1);
}
// Loaded only after the check above, so nothing connects to a database that is not on this computer.
const db = require('../db/knex');
const staffAuth = require('../services/staffAuth');

let failed = 0;
// A failed check is counted, not thrown, so one run lists every problem.
// The exit code at the end tells a script whether anything failed.
function check(name, ok, detail = '') {
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? ` (${detail})` : ''}`);
}

// The 6-digit code an authenticator app would show right now.
// Why: Staff sign-in needs the second step, and this script has no phone,
// so it works the code out from the secret it just made for the test account.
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

// One browser: keeps cookies, never follows redirects.
class Client {
  constructor() { this.cookies = new Map(); this.csrf = ''; }
  async request(method, path, form, headers = {}) {
    const h = { ...headers };
    if (this.cookies.size) h.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    let body;
    if (form) { h['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    // Why manual: the checks read each redirect's status and address, which following it would hide.
    const res = await fetch(BASE + path, { method, headers: h, body, redirect: 'manual' });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';'); const at = pair.indexOf('=');
      this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const text = await res.text();
    const token = text.match(/name="_csrf" value="([0-9a-f]+)"/);
    if (token) this.csrf = token[1];
    return { status: res.status, text, location: res.headers.get('location') || '' };
  }
  get(path) { return this.request('GET', path); }
  // A staff form post with this browser's CSRF token.
  post(path, form = {}) { return this.request('POST', path, { _csrf: this.csrf, ...form }); }
}

// Makes a test staff account with this role and signs it in over HTTP.
// The digit in 'admin1' and 'admin2' only keeps their emails apart; both are admins.
// Why a random X-Forwarded-For: sign-in is rate limited per address, so each
// test account signs in from its own made-up address.
async function staff(role, stamp, password, hash) {
  const secret = staffAuth.generateTotpSecret();
  const email = `uni-${role}-${stamp}@example.test`;
  const [{ staff_user_id: id }] = await db('staff_users').insert({ email, full_name: `Uni ${role} ${stamp}`, password_hash: hash, role: role.replace(/\d$/, ''), totp_secret_ciphertext: staffAuth.encryptTotpSecret(secret), totp_enabled: true }).returning('staff_user_id');
  const client = new Client();
  const res = await client.request('POST', '/login', { email, password, totp_code: totp(secret) }, { 'X-Forwarded-For': `10.9.${crypto.randomInt(1, 250)}.${crypto.randomInt(1, 250)}` });
  check(`${role} signs in`, res.status >= 300 && res.status < 400, `status ${res.status}`);
  client.id = id;
  return client;
}

// Runs the whole story in order, from the public form to the last release. Later checks use what earlier ones saved.
async function main() {
  const stamp = Date.now().toString(36);
  const password = crypto.randomBytes(18).toString('base64url');
  const hash = await staffAuth.hashPassword(password);
  const audits = (action, key) => db('staff_audit_events').where({ action, target_key: String(key) }).orderBy('staff_audit_event_id');

  // ---------- Public application ----------
  const visitor = new Client();
  const problem = await db('university_problems').where({ status: 'open' }).orderBy('problem_id').first();
  check('there is an open problem to apply for', Boolean(problem));
  let res = await visitor.get('/university-projects');
  check('board Apply links open the application form', res.status === 200 && res.text.includes(`/university-projects/apply?problem=${problem.slug}`) && !res.text.includes('/contact?type=university&amp;problem='));
  res = await visitor.get(`/university-projects/apply?problem=${problem.slug}`);
  check('application form renders for an open problem', res.status === 200 && /name="team_name"/.test(res.text) && /name="proposal"/.test(res.text) && /name="consent_to_contact"/.test(res.text) && /name="website"/.test(res.text));
  res = await visitor.get('/university-projects/apply?problem=no-such-problem');
  check('an unknown problem goes back to the board', res.status === 302 && res.location.startsWith('/university-projects'));

  const team = `Check Team ${stamp}`;
  const email = `team-${stamp}@example.test`;
  // opened_at is 20 seconds ago so the form's 5 second time trap lets the valid post through.
  // Each refused post below changes one answer, so the check shows which rule stopped it.
  const good = { problem: problem.slug, opened_at: String(Date.now() - 20000), website: '', team_name: team, university: 'Check University', contact_name: 'Check Contact', contact_email: email, members: 'Two students.', proposal: 'We would test three designs.', consent_to_contact: 'on' };
  const count = async () => Number((await db('university_applications').where({ team_name: team }).count({ n: '*' }).first()).n);

  res = await visitor.request('POST', '/university-projects/apply', { ...good, website: 'http://spam.example' });
  check('hidden field filled in: quiet thank-you, nothing saved', res.status === 302 && res.location.endsWith('/thanks') && (await count()) === 0);
  res = await visitor.request('POST', '/university-projects/apply', { ...good, opened_at: String(Date.now()) });
  check('sent too fast: form comes back, nothing saved', res.status === 422 && /not sent yet/.test(res.text) && (await count()) === 0);
  res = await visitor.request('POST', '/university-projects/apply', { ...good, contact_email: 'not-an-email', consent_to_contact: '' });
  check('invalid answers: 422 with messages, nothing saved', res.status === 422 && /name@example\.com/.test(res.text) && /consent/.test(res.text) && (await count()) === 0);
  res = await visitor.request('POST', '/university-projects/apply', good, { Origin: 'https://other.example' });
  check('a post from another site is refused, nothing saved', res.status === 403 && (await count()) === 0);
  res = await visitor.request('POST', '/university-projects/apply', good, { Origin: BASE });
  check('valid application redirects to the thank-you page', res.status === 302 && res.location === '/university-projects/apply/thanks', `status ${res.status}`);
  const app = await db('university_applications').where({ team_name: team }).first();
  check('application row saved, linked to the problem, status to_score', Boolean(app) && app.problem_id === problem.problem_id && app.status === 'to_score' && app.contact_email === email);
  const inquiry = app && app.inquiry_id ? await db('inquiries').where({ inquiry_id: app.inquiry_id }).first() : null;
  check('a University inquiry is saved with it for the CRM', Boolean(inquiry) && inquiry.inquiry_type === 'university' && inquiry.status === 'new');
  res = await visitor.get('/university-projects/apply/thanks');
  check('thank-you page renders and does not claim an email was sent', res.status === 200 && /We have your application/i.test(res.text) && !/email (was|has been) sent|sent you an email/i.test(res.text));
  const id = app.application_id;
  const page = `/admin/university/applications/${id}`;

  // ---------- Role gates ----------
  res = await visitor.get('/admin/university');
  check('signed out: sent to sign in', res.status === 302 && res.location === '/login');
  const admin = await staff('admin1', stamp, password, hash);
  // Why a second admin: the release check proves the record names the admin who pressed the button.
  const admin2 = await staff('admin2', stamp, password, hash);
  const editor = await staff('editor', stamp, password, hash);
  const viewer = await staff('viewer', stamp, password, hash);

  for (const path of ['/admin/university', '/admin/university/applications', '/admin/university/scoring', '/admin/university/funding', page]) {
    // Viewers open every tab, read only (Kyle, note 7, 3 Dec 2026).
    res = await viewer.get(path);
    check(`viewer opens read only: GET ${path}`, res.status === 200 && !res.text.includes('/score"'));
  }
  await viewer.get('/admin/pages'); // picks up the viewer's CSRF token
  res = await viewer.post(`${page}/score`, { fit_score: 5, feasibility_score: 5, skills_score: 5, cost_score: 5 });
  check('viewer cannot score', res.status === 403 && !(await db('university_scores').where({ application_id: id, reviewer_id: viewer.id }).first()));

  for (const path of ['/admin/university', '/admin/university/applications', '/admin/university/scoring', '/admin/university/funding', page]) {
    res = await editor.get(path);
    check(`editor may open: GET ${path}`, res.status === 200, `status ${res.status}`);
  }
  res = await editor.get(page);
  check('editor does not see the contact email or admin controls', !res.text.includes(email) && !res.text.includes(`${page}/decision`));
  res = await editor.get('/admin/university/problems/new');
  check('editor cannot open the add-problem form', res.status === 403);
  res = await editor.post('/admin/university/problems', { title: `Editor problem ${stamp}`, description: 'x', skills: 'x', pillar_id: problem.pillar_id });
  check('editor cannot add a problem', res.status === 403 && !(await db('university_problems').where({ title: `Editor problem ${stamp}` }).first()));
  res = await editor.post(`${page}/decision`, { decision: 'approved', note: 'x' });
  check('editor cannot decide', res.status === 403 && (await db('university_applications').where({ application_id: id }).first()).status === 'to_score');
  res = await editor.post(`${page}/milestones`, { title: 'x', amount: '5' });
  check('editor cannot add a milestone', res.status === 403);

  // ---------- CSRF ----------
  res = await admin.get(page);
  check('admin opens the application and sees the contact email', res.status === 200 && res.text.includes(email));
  res = await admin.request('POST', `${page}/score`, { fit_score: 5, feasibility_score: 5, skills_score: 5, cost_score: 5 });
  check('a post without the CSRF token is refused', res.status === 403 && !(await db('university_scores').where({ application_id: id }).first()));
  res = await admin.get('/admin');
  const badge = res.text.match(/University board\s*<span class="admin-nav__count">(\d+)/);
  const toScore = Number((await db('university_applications').where({ status: 'to_score' }).count({ n: '*' }).first()).n);
  check('sidebar badge counts applications to score', Boolean(badge) && Number(badge[1]) === toScore, `badge ${badge && badge[1]}, rows ${toScore}`);

  // ---------- Problems ----------
  const title = `Check problem ${stamp}`;
  res = await admin.post('/admin/university/problems', { title: '', description: '', skills: '', pillar_id: '' });
  check('problem with missing answers is refused with messages', res.status === 422 && /Enter a title/.test(res.text));
  res = await admin.post('/admin/university/problems', { title, description: 'A test problem.', skills: 'Testing', pillar_id: problem.pillar_id, status: 'open' });
  const added = await db('university_problems').where({ title }).first();
  check('admin adds a problem', res.status === 302 && Boolean(added) && added.status === 'open' && Boolean(added.slug));
  check('adding a problem is audited', (await audits('university_problem_added', added.problem_id)).length === 1);
  res = await visitor.get('/university-projects');
  check('the new problem is on the public board', res.text.includes(`apply?problem=${added.slug}`));
  res = await admin.post(`/admin/university/problems/${added.problem_id}`, { title, description: 'A changed test problem.', skills: 'Testing', pillar_id: problem.pillar_id, status: 'open' });
  check('admin edits a problem', res.status === 302 && (await db('university_problems').where({ problem_id: added.problem_id }).first()).description === 'A changed test problem.');
  res = await admin.post(`/admin/university/problems/${added.problem_id}/status`, { status: 'closed' });
  check('admin closes a problem', res.status === 302 && (await db('university_problems').where({ problem_id: added.problem_id }).first()).status === 'closed');
  check('edit and close are audited', (await audits('university_problem_updated', added.problem_id)).length === 2);
  res = await visitor.get(`/university-projects/apply?problem=${added.slug}`);
  check('a closed problem takes no applications', res.status === 302);
  res = await admin.post(`/admin/university/problems/${added.problem_id}/status`, { status: 'open' });
  check('admin opens it again', (await db('university_problems').where({ problem_id: added.problem_id }).first()).status === 'open');

  // ---------- Scoring ----------
  res = await admin.post(`${page}/score`, { fit_score: 5, feasibility_score: 9, skills_score: 5, cost_score: 4 });
  check('a score outside 1 to 5 is refused', res.status === 302 && /error=scores/.test(res.location) && !(await db('university_scores').where({ application_id: id }).first()));
  res = await admin.post(`${page}/score`, { fit_score: 5, feasibility_score: 4, skills_score: 5, cost_score: 4, comment: 'Strong team.' });
  check('first reviewer scores (18)', res.status === 302 && /notice=scored/.test(res.location));
  res = await editor.post(`${page}/score`, { fit_score: 3, feasibility_score: 3, skills_score: 4, cost_score: 3 });
  check('second reviewer, an editor, scores (13)', res.status === 302 && /notice=scored/.test(res.location));
  let scores = await db('university_scores').where({ application_id: id });
  check('two score rows, one per reviewer', scores.length === 2);
  res = await admin.get(page);
  check('application page shows the average 15.5 of 20 and both reviewers', /15\.5 of 20/.test(res.text) && /2 reviewers/.test(res.text) && res.text.includes('Strong team.'));
  res = await admin.get('/admin/university/applications');
  check('applications table shows team, university, problem and average', res.text.includes(team) && res.text.includes('Check University') && /15\.5 of 20/.test(res.text));
  res = await editor.post(`${page}/score`, { fit_score: 4, feasibility_score: 3, skills_score: 4, cost_score: 3, back: 'scoring' });
  scores = await db('university_scores').where({ application_id: id });
  check('a reviewer changes their score: still one row each, now 14', scores.length === 2 && scores.find((s) => s.reviewer_id === editor.id).fit_score === 4 && /\/scoring\?notice=scored/.test(res.location));
  res = await admin.get('/admin/university/scoring');
  check('average is right after the change: 16', new RegExp(`${team}[\\s\\S]*?<td>16 <small>\\(2\\)`).test(res.text));
  check('scores are audited (2 added, 1 changed)', (await audits('university_score_added', id)).length === 2 && (await audits('university_score_changed', id)).length === 1);

  // ---------- Decision ----------
  res = await admin.post(`${page}/milestones`, { title: 'Too early', amount: '100' });
  check('no milestone before approval', /error=not_approved/.test(res.location) && !(await db('university_milestones').where({ application_id: id }).first()));
  res = await admin.post(`${page}/decision`, { decision: 'approved', note: '' });
  check('a decision needs a note', /error=note/.test(res.location) && (await db('university_applications').where({ application_id: id }).first()).status === 'to_score');
  res = await admin.post(`${page}/decision`, { decision: 'approved', note: 'Best fit for the crews.' });
  let row = await db('university_applications').where({ application_id: id }).first();
  check('admin approves: status, who, when and note saved', res.status === 302 && row.status === 'approved' && row.decided_by === admin.id && Boolean(row.decided_at) && row.decision_note === 'Best fit for the crews.');
  check('the problem moves to Team selected', (await db('university_problems').where({ problem_id: problem.problem_id }).first()).status === 'team_selected');
  check('approval is audited', (await audits('university_application_approved', id)).length === 1);
  res = await editor.post(`${page}/score`, { fit_score: 1, feasibility_score: 1, skills_score: 1, cost_score: 1 });
  check('scores cannot change after a decision', /error=decided/.test(res.location) && (await db('university_scores').where({ application_id: id, reviewer_id: editor.id }).first()).fit_score === 4);
  res = await admin.post(`${page}/decision`, { decision: 'declined', note: 'Second thoughts.' });
  check('a decided application cannot be decided again', /error=not_to_score/.test(res.location) && (await db('university_applications').where({ application_id: id }).first()).status === 'approved');

  // Decline and reopen, on a seeded sample application.
  const other = await db('university_applications').where({ status: 'to_score' }).whereNot({ application_id: id }).first();
  if (other) {
    const otherPage = `/admin/university/applications/${other.application_id}`;
    res = await admin.post(`${otherPage}/decision`, { decision: 'declined', note: 'Not this term.' });
    check('admin declines another team', (await db('university_applications').where({ application_id: other.application_id }).first()).status === 'declined');
    res = await admin.post(`${otherPage}/decision`, { decision: 'reopen', note: 'Declined by mistake.' });
    row = await db('university_applications').where({ application_id: other.application_id }).first();
    check('admin reopens it for scoring, audited', row.status === 'to_score' && row.decided_by === null && (await audits('university_application_reopened', other.application_id)).length >= 1);
  }

  // ---------- Milestones, reports, release ----------
  res = await admin.post(`${page}/milestones`, { title: 'Bad amount', amount: 'lots' });
  check('a milestone needs a real amount', /error=milestone/.test(res.location));
  await admin.post(`${page}/milestones`, { title: 'Kickoff', amount: '500', due_on: '2027-01-15' });
  await admin.post(`${page}/milestones`, { title: 'Midpoint prototype', amount: '1,000.50' });
  await admin.post(`${page}/milestones`, { title: 'Extra', amount: '25' });
  let ms = await db('university_milestones').where({ application_id: id }).orderBy('milestone_id');
  check('admin adds milestones, amounts stored in cents', ms.length === 3 && ms[0].amount_cents === 50000 && ms[1].amount_cents === 100050 && ms.every((m) => m.status === 'planned'));
  check('adding a milestone is audited', (await audits('university_milestone_added', ms[0].milestone_id)).length === 1);
  const [kickoff, midpoint, extra] = ms;
  res = await admin.post(`/admin/university/milestones/${extra.milestone_id}/remove`);
  check('an untouched milestone can be removed, audited', !(await db('university_milestones').where({ milestone_id: extra.milestone_id }).first()) && (await audits('university_milestone_removed', extra.milestone_id)).length === 1);

  res = await admin.post(`/admin/university/milestones/${kickoff.milestone_id}/release`);
  row = await db('university_milestones').where({ milestone_id: kickoff.milestone_id }).first();
  check('release refused before a progress report', /error=need_report/.test(res.location) && row.status === 'planned' && row.released_at === null && (await audits('university_funding_released', kickoff.milestone_id)).length === 0);
  // Even if the status were changed some other way, the report row must exist.
  await db('university_milestones').where({ milestone_id: midpoint.milestone_id }).update({ status: 'report_received' });
  res = await admin.post(`/admin/university/milestones/${midpoint.milestone_id}/release`);
  check('release refused when the status says Due but no report is on record', /error=need_report/.test(res.location) && (await db('university_milestones').where({ milestone_id: midpoint.milestone_id }).first()).status === 'report_received');
  // Put back, so the checks below start from a milestone that is still planned.
  await db('university_milestones').where({ milestone_id: midpoint.milestone_id }).update({ status: 'planned' });

  res = await admin.post(`/admin/university/milestones/${kickoff.milestone_id}/report`, { summary: '' });
  check('a progress report needs text', /error=report/.test(res.location));
  res = await admin.post(`/admin/university/milestones/${kickoff.milestone_id}/report`, { summary: 'Team met the crews and agreed the plan.' });
  row = await db('university_milestones').where({ milestone_id: kickoff.milestone_id }).first();
  const report = await db('university_progress_reports').where({ milestone_id: kickoff.milestone_id }).first();
  check('progress report recorded: row saved, who received it, milestone now Due', Boolean(report) && report.received_by === admin.id && row.status === 'report_received');
  check('the report is audited', (await audits('university_report_recorded', kickoff.milestone_id)).length === 1);
  res = await editor.post(`/admin/university/milestones/${kickoff.milestone_id}/release`);
  check('editor cannot release funding', res.status === 403 && (await db('university_milestones').where({ milestone_id: kickoff.milestone_id }).first()).status === 'report_received');

  res = await admin2.get('/admin/university/funding');
  check('Funding tab shows Record release for the due milestone', res.status === 200 && res.text.includes(`/admin/university/milestones/${kickoff.milestone_id}/release`) && !res.text.includes(`/admin/university/milestones/${midpoint.milestone_id}/release`));
  res = await admin2.post(`/admin/university/milestones/${kickoff.milestone_id}/release`, { back: 'funding' });
  row = await db('university_milestones').where({ milestone_id: kickoff.milestone_id }).first();
  check('release works after the report: who and when recorded', /\/funding\?notice=released/.test(res.location) && row.status === 'released' && row.released_by === admin2.id && Boolean(row.released_at));
  let released = await audits('university_funding_released', kickoff.milestone_id);
  check('the release is audited with the amount', released.length === 1 && released[0].staff_user_id === admin2.id && released[0].details.amount_cents === 50000);
  res = await admin.post(`/admin/university/milestones/${kickoff.milestone_id}/release`);
  check('a released milestone cannot be released twice', /error=already_released/.test(res.location) && (await audits('university_funding_released', kickoff.milestone_id)).length === 1);
  res = await admin.post(`/admin/university/milestones/${kickoff.milestone_id}/remove`);
  check('a released milestone cannot be removed', /error=has_history/.test(res.location) && Boolean(await db('university_milestones').where({ milestone_id: kickoff.milestone_id }).first()));

  res = await admin.get(page);
  check('application page totals: planned $1,500.50, released $500', /Planned <strong>\$1,500\.50<\/strong>/.test(res.text) && /Released <strong>\$500<\/strong>/.test(res.text) && /Still to release <strong>\$1,000\.50<\/strong>/.test(res.text));
  res = await admin.get('/admin/university/funding');
  check('Funding tab lists the milestones and the report', res.text.includes('Midpoint prototype') && res.text.includes('Team met the crews'));

  res = await admin.post(`/admin/university/milestones/${kickoff.milestone_id}/reverse`, { reason: '' });
  check('undoing a release needs a reason', /error=reason/.test(res.location) && (await db('university_milestones').where({ milestone_id: kickoff.milestone_id }).first()).status === 'released');
  res = await admin.post(`/admin/university/milestones/${kickoff.milestone_id}/reverse`, { reason: 'Recorded on the wrong milestone.' });
  row = await db('university_milestones').where({ milestone_id: kickoff.milestone_id }).first();
  const reversed = await audits('university_release_reversed', kickoff.milestone_id);
  released = await audits('university_funding_released', kickoff.milestone_id);
  check('undo is a new audit row that keeps the first release', row.status === 'report_received' && row.released_at === null && reversed.length === 1 && reversed[0].details.released_by === admin2.id && reversed[0].details.reason === 'Recorded on the wrong milestone.' && released.length === 1);
  res = await admin.post(`${page}/decision`, { decision: 'reopen', note: 'x' });
  check('an approved team with milestones cannot be reopened', /error=reopen/.test(res.location) && (await db('university_applications').where({ application_id: id }).first()).status === 'approved');

  res = await admin.get('/admin/security/audit');
  check('the audit log page reads the new rows in plain words', res.status === 200 && /Undid a funding release/.test(res.text) && /Recorded a funding release/.test(res.text));

  await db.destroy();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
}

main().catch(async (error) => { console.error(error); await db.destroy(); process.exit(1); });
