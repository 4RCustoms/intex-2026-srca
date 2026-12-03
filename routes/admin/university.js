// University board (/admin/university): problems for student teams, their
// applications, scoring and funding released in stages (Kyle's admin-v2 design).
//
// Who may do what:
//   editors and admins  open the area and score applications (the design shows
//                       editors scoring).
//   admins only         add and edit problems, decide on an application, add
//                       milestones, record progress reports, record or undo a
//                       funding release. Only admins see the team's contact
//                       details, as in the rest of the CRM.
//   viewers             open every page, read only (Kyle, 3 Dec 2026).
//
// The site records funding; it never moves money. Every change here writes a
// row to staff_audit_events in the same transaction as the change.

const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const uni = require('../../services/university');

const router = express.Router();
// Why: Each route names the lowest role allowed, and the server checks it on every request. Hiding a button is not a check.
const scorer = staffAuth.requireRole('editor');
const admin = staffAuth.requireRole('admin');
const look = staffAuth.requireRole('viewer'); // Why: Every role may look (Kyle, 3 Dec 2026); scoring stays with editors.
const BASE = '/admin/university';

const NOTICES = {
  problem_added: 'Problem added.',
  problem_saved: 'Problem saved.',
  problem_status: 'Status changed.',
  scored: 'Your scores are saved.',
  approved: 'Team approved. Add their funding milestones next.',
  declined: 'Marked as not selected.',
  withdrawn: 'Marked as withdrawn.',
  reopened: 'Reopened for scoring.',
  milestone_added: 'Milestone added.',
  milestone_removed: 'Milestone removed.',
  report_recorded: 'Progress report recorded.',
  released: 'Release recorded.',
  reversed: 'Release undone.',
};
const ERRORS = {
  scores: 'Choose a score from 1 to 5 for all four criteria.',
  decided: 'This application already has a decision, so scores can no longer change.',
  decision: 'Choose Approve, Not selected or Withdrawn.',
  note: 'Write a short note for this decision.',
  not_to_score: 'This application already has a decision.',
  reopen: 'This application cannot be reopened while it has milestones.',
  not_approved: 'Milestones can only be added for an approved team.',
  milestone: 'Enter a milestone name and an amount above zero, like 500 or 1,250.50.',
  due: 'Enter the due date as a real date.',
  report: 'Write what the progress report says.',
  report_date: 'Enter the date the report arrived as a real date, not in the future.',
  need_report: 'Record a progress report for this milestone before releasing its funding.',
  already_released: 'This milestone is already released.',
  not_released: 'This milestone is not released.',
  reason: 'Write why the release is being undone.',
  has_history: 'A milestone with a report or a release cannot be removed.',
};

// Why: An id from the address must be a short whole number, so it fits a database integer and nothing else reaches a query.
const idOf = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);
const notFound = (res) => res.status(404).render('public/message', { title: 'Not found', description: 'This record does not exist.', noindex: true, heading: 'Not found', body: 'This record does not exist or was removed.' });
// Why: Takes the transaction, so the audit row is saved with the change or not at all.
const audit = (trx, req, action, targetType, targetKey, details = {}) => trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action, target_type: targetType, target_key: String(targetKey), details });
// Why: The address carries only a key and the words come from the lists above, so a made-up link cannot put its own text on the page.
const flash = (req) => ({ notice: NOTICES[req.query.notice] || null, error: ERRORS[req.query.error] || null });
// Tells a page whether to show the admin controls. Each POST route still checks the role itself.
const isAdmin = (req) => req.staffUser.role === 'admin';

// Applications with their problem, how many reviewers scored, and the average total.
async function applicationRows() {
  const [apps, scores] = await Promise.all([
    // Applications still to score come first, because those need action; then newest first.
    db('university_applications as a').join('university_problems as p', 'p.problem_id', 'a.problem_id')
      .select('a.application_id', 'a.team_name', 'a.university', 'a.status', 'a.created_at', 'a.problem_id', 'p.title as problem_title')
      .orderByRaw("case a.status when 'to_score' then 0 else 1 end").orderBy('a.created_at', 'desc'),
    // Why: All scores are read in one query and matched below, so the list does not run one query per application.
    db('university_scores').select('*'),
  ]);
  for (const app of apps) {
    app.scores = scores.filter((s) => s.application_id === app.application_id);
    app.average = uni.averageTotal(app.scores);
  }
  return apps;
}

// Every page in this area is drawn here, so none can miss the no-store header or the noindex flag.
const page = (res, view, tab, locals) => {
  // Why: These pages show applicants' names and proposals, so no browser or proxy may keep a copy.
  res.set('Cache-Control', 'no-store');
  res.render(`admin/university/${view}`, { title: 'University board | SR&C staff', description: 'Problems for student teams, their applications, scoring and funding.', noindex: true, tab, uni, ...locals });
};

// ---------- Problems ----------

// The Problems tab. Open problems first, then those with a team, then closed; newest first within each.
router.get('/', look, async (req, res, next) => {
  try {
    const problems = await db('university_problems as u').join('pillars as pl', 'pl.pillar_id', 'u.pillar_id')
      .select('u.*', 'pl.name as pillar_name',
        db('university_applications as a').whereRaw('a.problem_id = u.problem_id').count('*').as('applications'))
      .orderByRaw("case u.status when 'open' then 0 when 'team_selected' then 1 else 2 end").orderBy('u.posted_on', 'desc');
    page(res, 'problems', 'problems', { problems, canManage: isAdmin(req), ...flash(req) });
  } catch (error) { next(error); }
});

// Draws the add and edit form. Why 422: a form sent back with mistakes is not a success, and the status says so.
async function problemForm(res, { problem, values, errors = {} }) {
  const [pillars, projects] = await Promise.all([db('pillars').orderBy('sort_order').select('pillar_id', 'name'), db('projects').orderBy('name').select('project_id', 'name')]);
  res.status(Object.keys(errors).length ? 422 : 200);
  page(res, 'problem-form', 'problems', { problem, values, errors, pillars, projects });
}

// Reads and checks the problem form. Pillar and project must be real records.
async function readProblem(body) {
  const values = {
    title: uni.clean(body.title, 160),
    description: uni.clean(body.description, 4000),
    skills: uni.clean(body.skills, 200),
    pillar_id: idOf(body.pillar_id),
    project_id: body.project_id ? idOf(body.project_id) : null,
    status: uni.clean(body.status, 20) || 'open',
  };
  const errors = {};
  if (!values.title) errors.title = 'Enter a title.';
  if (!values.description) errors.description = 'Describe the problem.';
  if (!values.skills) errors.skills = 'List the skills a team needs.';
  if (!values.pillar_id || !(await db('pillars').where({ pillar_id: values.pillar_id }).first())) errors.pillar_id = 'Choose an area of work.';
  if (body.project_id && (!values.project_id || !(await db('projects').where({ project_id: values.project_id }).first()))) errors.project_id = 'Choose a project from the list.';
  if (!Object.hasOwn(uni.PROBLEM_STATUS, values.status)) errors.status = 'Choose a status from the list.';
  return { values, errors };
}

// Only admins add problems, so only admins get the blank form.
router.get('/problems/new', admin, (req, res, next) => problemForm(res, { problem: null, values: { status: 'open' } }).catch(next));

// Adds a problem (admins only). The posted date is today's, set here and not typed.
router.post('/problems', admin, async (req, res, next) => {
  try {
    const { values, errors } = await readProblem(req.body);
    if (Object.keys(errors).length) return problemForm(res, { problem: null, values, errors });
    // The public address comes from the title; a number is added when it is taken.
    const base = uni.slugify(values.title) || 'problem';
    let slug = base;
    for (let n = 2; await db('university_problems').where({ slug }).first(); n += 1) slug = `${base}-${n}`;
    await db.transaction(async (trx) => {
      const [row] = await trx('university_problems').insert({ ...values, slug, posted_on: new Date().toISOString().slice(0, 10) }).returning('problem_id');
      await audit(trx, req, 'university_problem_added', 'university_problem', row.problem_id, { title: values.title });
    });
    res.redirect(`${BASE}?notice=problem_added`);
  } catch (error) { next(error); }
});

// The edit form, filled with the saved problem (admins only).
router.get('/problems/:id/edit', admin, async (req, res, next) => {
  try {
    const problem = idOf(req.params.id) && await db('university_problems').where({ problem_id: idOf(req.params.id) }).first();
    if (!problem) return notFound(res);
    await problemForm(res, { problem, values: problem });
  } catch (error) { next(error); }
});

// Saves an edit. Why: The audit row names only the fields that changed, and nothing is written when nothing changed.
router.post('/problems/:id', admin, async (req, res, next) => {
  try {
    const problem = idOf(req.params.id) && await db('university_problems').where({ problem_id: idOf(req.params.id) }).first();
    if (!problem) return notFound(res);
    const { values, errors } = await readProblem(req.body);
    if (Object.keys(errors).length) return problemForm(res, { problem, values, errors });
    // Why String: the form sends text and the database returns numbers, so both sides are compared as text.
    const changed = Object.keys(values).filter((key) => String(values[key] ?? '') !== String(problem[key] ?? ''));
    if (changed.length) {
      await db.transaction(async (trx) => {
        await trx('university_problems').where({ problem_id: problem.problem_id }).update(values);
        const details = { fields: changed };
        if (changed.includes('status')) Object.assign(details, { from: uni.PROBLEM_STATUS[problem.status].label, to: uni.PROBLEM_STATUS[values.status].label });
        await audit(trx, req, 'university_problem_updated', 'university_problem', problem.problem_id, details);
      });
    }
    res.redirect(`${BASE}?notice=problem_saved`);
  } catch (error) { next(error); }
});

// Open or close a problem from the list.
router.post('/problems/:id/status', admin, async (req, res, next) => {
  try {
    const problem = idOf(req.params.id) && await db('university_problems').where({ problem_id: idOf(req.params.id) }).first();
    if (!problem) return notFound(res);
    const status = req.body.status;
    // Why: "Team selected" is set only by approving an application, never from this button.
    if (!['open', 'closed'].includes(status)) return res.redirect(BASE);
    if (status !== problem.status) {
      await db.transaction(async (trx) => {
        await trx('university_problems').where({ problem_id: problem.problem_id }).update({ status });
        await audit(trx, req, 'university_problem_updated', 'university_problem', problem.problem_id, { fields: ['status'], from: uni.PROBLEM_STATUS[problem.status].label, to: uni.PROBLEM_STATUS[status].label });
      });
    }
    res.redirect(`${BASE}?notice=problem_status`);
  } catch (error) { next(error); }
});

// ---------- Applications and scoring ----------

// The Applications tab: every application with its scores so far.
router.get('/applications', look, async (req, res, next) => {
  try {
    page(res, 'applications', 'applications', { apps: await applicationRows(), ...flash(req) });
  } catch (error) { next(error); }
});

// The Scoring tab. `mine` is the signed-in person's own scores, so the form opens with what they gave before.
router.get('/scoring', look, async (req, res, next) => {
  try {
    const apps = await applicationRows();
    for (const app of apps) app.mine = app.scores.find((s) => s.reviewer_id === req.staffUser.staff_user_id) || null;
    page(res, 'scoring', 'scoring', { apps, canManage: isAdmin(req), ...flash(req) });
  } catch (error) { next(error); }
});

// One application with its problem and who decided it. Null for a bad or unknown id, so the caller shows Not found.
async function loadApplication(id) {
  if (!id) return null;
  const app = await db('university_applications as a').join('university_problems as p', 'p.problem_id', 'a.problem_id')
    .leftJoin('staff_users as d', 'd.staff_user_id', 'a.decided_by')
    .select('a.*', 'p.title as problem_title', 'p.status as problem_status', 'd.full_name as decided_by_name')
    .where('a.application_id', id).first();
  return app || null;
}

// One application: its scores, milestones and progress reports, and planned against released funding.
router.get('/applications/:id', look, async (req, res, next) => {
  try {
    const app = await loadApplication(idOf(req.params.id));
    if (!app) return notFound(res);
    const [scores, milestones, reports] = await Promise.all([
      db('university_scores as s').join('staff_users as u', 'u.staff_user_id', 's.reviewer_id').where('s.application_id', app.application_id)
        .select('s.*', 'u.full_name as reviewer_name').orderBy('s.created_at'),
      db('university_milestones as m').leftJoin('staff_users as u', 'u.staff_user_id', 'm.released_by').where('m.application_id', app.application_id)
        // Why: Milestones run in due-date order. One with no date goes last, then the order they were added.
        .select('m.*', 'u.full_name as released_by_name').orderByRaw('m.due_on nulls last').orderBy('m.milestone_id'),
      db('university_progress_reports as r').join('university_milestones as m', 'm.milestone_id', 'r.milestone_id').leftJoin('staff_users as u', 'u.staff_user_id', 'r.received_by')
        .where('m.application_id', app.application_id).select('r.*', 'u.full_name as received_by_name').orderBy('r.submitted_at'),
    ]);
    for (const m of milestones) m.reports = reports.filter((r) => r.milestone_id === m.milestone_id);
    const sum = (rows) => rows.reduce((total, m) => total + m.amount_cents, 0);
    page(res, 'application', 'applications', {
      app, scores, milestones,
      mine: scores.find((s) => s.reviewer_id === req.staffUser.staff_user_id) || null,
      average: uni.averageTotal(scores),
      planned: sum(milestones), released: sum(milestones.filter((m) => m.status === 'released')),
      canManage: isAdmin(req), today: new Date().toISOString().slice(0, 10),
      ...flash(req),
    });
  } catch (error) { next(error); }
});

// Each reviewer has one set of scores per application and may change it until a decision is made.
router.post('/applications/:id/score', scorer, async (req, res, next) => {
  try {
    const id = idOf(req.params.id);
    const app = id && await db('university_applications').where({ application_id: id }).first();
    if (!app) return notFound(res);
    // The Scoring tab posts here too, and goes back to where the person was.
    const back = req.body.back === 'scoring' ? `${BASE}/scoring` : `${BASE}/applications/${id}`;
    const scores = uni.readScores(req.body);
    if (!scores) return res.redirect(`${back}?error=scores`);
    const comment = uni.clean(req.body.comment, 2000) || null;
    const reviewer = req.staffUser.staff_user_id;
    const saved = await db.transaction(async (trx) => {
      // Locked so a decision made at the same moment cannot be scored after.
      const current = await trx('university_applications').where({ application_id: id }).forUpdate().first();
      if (current.status !== 'to_score') return false;
      const before = await trx('university_scores').where({ application_id: id, reviewer_id: reviewer }).first();
      // The Scoring tab has no comment box, so a comment written earlier is kept.
      const row = { ...scores, comment: req.body.comment === undefined && before ? before.comment : comment, updated_at: trx.fn.now() };
      if (before) await trx('university_scores').where({ score_id: before.score_id }).update(row);
      else await trx('university_scores').insert({ application_id: id, reviewer_id: reviewer, ...row });
      await audit(trx, req, before ? 'university_score_changed' : 'university_score_added', 'university_application', id, { total: uni.totalOf(scores), ...(before ? { before: uni.totalOf(before) } : {}) });
      return true;
    });
    res.redirect(saved ? `${back}?notice=scored` : `${back}?error=decided`);
  } catch (error) { next(error); }
});

// Approve, not selected or withdrawn, with a note. Reopen puts it back to score.
router.post('/applications/:id/decision', admin, async (req, res, next) => {
  try {
    const id = idOf(req.params.id);
    if (!id || !(await db('university_applications').where({ application_id: id }).first())) return notFound(res);
    const back = `${BASE}/applications/${id}`;
    const decision = req.body.decision;
    const note = uni.clean(req.body.note, 2000);
    if (!['approved', 'declined', 'withdrawn', 'reopen'].includes(decision)) return res.redirect(`${back}?error=decision`);
    // Why: Every decision needs a note, so the audit log says why as well as who.
    if (!note) return res.redirect(`${back}?error=note`);
    const result = await db.transaction(async (trx) => {
      // Locked so two admins deciding at the same moment cannot both save.
      const app = await trx('university_applications').where({ application_id: id }).forUpdate().first();
      if (decision === 'reopen') {
        if (app.status === 'to_score') return 'not_to_score';
        // Why: Milestones mean funding is planned for this team, so the approval cannot be taken back while they exist.
        const milestones = await trx('university_milestones').where({ application_id: id }).count({ n: '*' }).first();
        if (Number(milestones.n)) return 'reopen';
        // Why: The old decision is cleared so the page shows none. Its audit row keeps who decided and why.
        await trx('university_applications').where({ application_id: id }).update({ status: 'to_score', decision_note: null, decided_by: null, decided_at: null });
        await audit(trx, req, 'university_application_reopened', 'university_application', id, { from: uni.APPLICATION_STATUS[app.status].label, to: uni.APPLICATION_STATUS.to_score.label, note });
        return null;
      }
      // Why: A decision is made once. Changing it means reopening first, which leaves its own audit row.
      if (app.status !== 'to_score') return 'not_to_score';
      await trx('university_applications').where({ application_id: id }).update({ status: decision, decision_note: note, decided_by: req.staffUser.staff_user_id, decided_at: trx.fn.now() });
      const details = { from: uni.APPLICATION_STATUS.to_score.label, to: uni.APPLICATION_STATUS[decision].label, note };
      // An approved team takes the problem off the open list on the public board.
      if (decision === 'approved') {
        // Why status open: only an open problem moves. One that staff closed stays closed.
        const moved = await trx('university_problems').where({ problem_id: app.problem_id, status: 'open' }).update({ status: 'team_selected' });
        if (moved) details.problem = 'Team selected';
      }
      await audit(trx, req, `university_application_${decision}`, 'university_application', id, details);
      return null;
    });
    if (result) return res.redirect(`${back}?error=${result}`);
    res.redirect(`${back}?notice=${decision === 'reopen' ? 'reopened' : decision}`);
  } catch (error) { next(error); }
});

// ---------- Funding and reports ----------

// The Funding tab: every milestone for every team with its latest progress report, and the planned and released totals.
router.get('/funding', look, async (req, res, next) => {
  try {
    const milestones = await db('university_milestones as m').join('university_applications as a', 'a.application_id', 'm.application_id').join('university_problems as p', 'p.problem_id', 'a.problem_id')
      .select('m.*', 'a.team_name', 'p.title as problem_title',
        db('university_progress_reports as r').whereRaw('r.milestone_id = m.milestone_id').orderBy('r.submitted_at', 'desc').limit(1).select('r.summary').as('report_summary'),
        db('university_progress_reports as r').whereRaw('r.milestone_id = m.milestone_id').max('r.submitted_at').as('report_at'))
      .orderBy('a.application_id').orderByRaw('m.due_on nulls last').orderBy('m.milestone_id');
    const sum = (rows) => rows.reduce((total, m) => total + m.amount_cents, 0);
    page(res, 'funding', 'funding', { milestones, planned: sum(milestones), released: sum(milestones.filter((m) => m.status === 'released')), canManage: isAdmin(req), ...flash(req) });
  } catch (error) { next(error); }
});

// Adds a funding milestone (admins only).
router.post('/applications/:id/milestones', admin, async (req, res, next) => {
  try {
    const id = idOf(req.params.id);
    const app = id && await db('university_applications').where({ application_id: id }).first();
    if (!app) return notFound(res);
    const back = `${BASE}/applications/${id}`;
    // Why: Funding is planned only for a team that was approved.
    if (app.status !== 'approved') return res.redirect(`${back}?error=not_approved`);
    const title = uni.clean(req.body.title, 160);
    // Why: Money is kept as whole cents, so totals never pick up rounding errors.
    const cents = uni.parseAmount(req.body.amount);
    if (!title || !cents) return res.redirect(`${back}?error=milestone#milestones`);
    const due = req.body.due_on ? uni.parseDate(req.body.due_on) : null;
    if (req.body.due_on && !due) return res.redirect(`${back}?error=due#milestones`);
    await db.transaction(async (trx) => {
      const [row] = await trx('university_milestones').insert({ application_id: id, title, due_on: due, amount_cents: cents }).returning('milestone_id');
      await audit(trx, req, 'university_milestone_added', 'university_milestone', row.milestone_id, { application_id: id, title, amount_cents: cents });
    });
    res.redirect(`${back}?notice=milestone_added#milestones`);
  } catch (error) { next(error); }
});

// One milestone step, with the row locked so two people cannot act on it at once.
// `step(trx, milestone)` returns an error key, or null when it saved.
function milestoneAction(notice, step) {
  return async (req, res, next) => {
    try {
      const id = idOf(req.params.id);
      const found = id && await db('university_milestones').where({ milestone_id: id }).first();
      if (!found) return notFound(res);
      // The Funding tab posts here too, and goes back to where the person was.
      const back = req.body.back === 'funding' ? `${BASE}/funding` : `${BASE}/applications/${found.application_id}`;
      const anchor = req.body.back === 'funding' ? '' : '#milestones';
      const problem = await db.transaction(async (trx) => {
        // Why read again: the first read is only for the 404 and the way back. This locked read is the one the step trusts.
        const milestone = await trx('university_milestones').where({ milestone_id: id }).forUpdate().first();
        return milestone ? step(trx, milestone, req) : 'has_history';
      });
      res.redirect(problem ? `${back}?error=${problem}${anchor}` : `${back}?notice=${notice}${anchor}`);
    } catch (error) { next(error); }
  };
}

// Records a progress report for a milestone (admins only). A report on record is what allows the release below.
router.post('/milestones/:id/report', admin, milestoneAction('report_recorded', async (trx, m, req) => {
  const summary = uni.clean(req.body.summary, 4000);
  if (!summary) return 'report';
  const today = new Date().toISOString().slice(0, 10);
  const day = req.body.submitted_on ? uni.parseDate(req.body.submitted_on) : today;
  if (!day || day > today) return 'report_date';
  // Why: Recording a report sets the status back to report_received, which would undo a release with no reason given.
  if (m.status === 'released') return 'already_released';
  // Noon UTC, so the day reads the same in Honiara and in Utah.
  const [row] = await trx('university_progress_reports').insert({ milestone_id: m.milestone_id, summary, submitted_at: `${day}T12:00:00Z`, received_by: req.staffUser.staff_user_id }).returning('report_id');
  await trx('university_milestones').where({ milestone_id: m.milestone_id }).update({ status: 'report_received' });
  await audit(trx, req, 'university_report_recorded', 'university_milestone', m.milestone_id, { application_id: m.application_id, report_id: row.report_id });
  return null;
}));

// Why: Funding is released only after that milestone's progress report is on
// record. The status alone is not trusted: the report row must exist.
router.post('/milestones/:id/release', admin, milestoneAction('released', async (trx, m, req) => {
  if (m.status === 'released') return 'already_released';
  const report = await trx('university_progress_reports').where({ milestone_id: m.milestone_id }).first();
  if (m.status !== 'report_received' || !report) return 'need_report';
  await trx('university_milestones').where({ milestone_id: m.milestone_id }).update({ status: 'released', released_by: req.staffUser.staff_user_id, released_at: trx.fn.now() });
  await audit(trx, req, 'university_funding_released', 'university_milestone', m.milestone_id, { application_id: m.application_id, title: m.title, amount_cents: m.amount_cents });
  return null;
}));

// Why: A release is never undone silently. Undoing needs a reason and writes
// its own audit row, which keeps who released it and when.
router.post('/milestones/:id/reverse', admin, milestoneAction('reversed', async (trx, m, req) => {
  if (m.status !== 'released') return 'not_released';
  const reason = uni.clean(req.body.reason, 500);
  if (!reason) return 'reason';
  // Why report_received: the progress report is still on record, so the milestone goes back to the step before release.
  await trx('university_milestones').where({ milestone_id: m.milestone_id }).update({ status: 'report_received', released_by: null, released_at: null });
  await audit(trx, req, 'university_release_reversed', 'university_milestone', m.milestone_id, { application_id: m.application_id, title: m.title, amount_cents: m.amount_cents, reason, released_by: m.released_by, released_at: m.released_at });
  return null;
}));

// Only a milestone with no report and no release can be removed.
router.post('/milestones/:id/remove', admin, milestoneAction('milestone_removed', async (trx, m, req) => {
  const report = await trx('university_progress_reports').where({ milestone_id: m.milestone_id }).first();
  if (m.status !== 'planned' || report) return 'has_history';
  await trx('university_milestones').where({ milestone_id: m.milestone_id }).del();
  await audit(trx, req, 'university_milestone_removed', 'university_milestone', m.milestone_id, { application_id: m.application_id, title: m.title, amount_cents: m.amount_cents });
  return null;
}));

module.exports = router;
