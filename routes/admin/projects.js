// Projects (/admin/projects): every project and business SR&C runs, with its
// pillar, place, status and recent field activity. Every role may
// look; only admins add, change, finish or delete (the gate for looking is in
// services/adminNav.js, the gates for changing are on each route below).
//
// These are the same `projects` rows the field app list, the impact map and
// the pillar pages read, so a saved change shows there on the next page load.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const reauth = require('../../services/reauth');
const projects = require('../../services/projectAdmin');
const { ENTRY_TYPES, RECORD_LABELS, VISIT_STATUSES } = require('../../services/fieldEntries');

const router = express.Router();
const look = staffAuth.requireRole('viewer'); // Why: Every role may look (Kyle, 3 Dec 2026).
const admin = staffAuth.requireRole('admin');

const FIELDS = ['name', 'pillar_id', 'kind', 'description', 'province', 'latitude', 'start_date', 'stage', 'is_sample'];
const NOTICES = { added: 'Project added.', saved: 'Saved.', finished: 'Marked as finished.', reopened: 'Marked as active again.', deleted: 'Project deleted.' };
const REVIEW = { pending: { label: 'Waiting for review', pill: 'new' }, approved: { label: 'Approved', pill: 'partner_donor' }, rejected: { label: 'Rejected', pill: 'closed' } };
const count = (n) => Number(n || 0).toLocaleString('en-US');
const sbd = (n) => `SBD ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

const notFound = (res) => res.status(404).render('public/message', { title: 'Not found', description: 'That project does not exist.', noindex: true, heading: 'Project not found', body: 'Go back to Projects and choose one from the list.' });

// One line saying what a field report recorded.
function summary(e) {
  const parts = [];
  if (e.entry_type === 'story') return e.story_title || '';
  if (e.visit_status) parts.push(VISIT_STATUSES[e.visit_status]);
  if (e.served_mode === 'named') parts.push(`${count(e.named_count)} named`);
  else if (e.people_served !== null) parts.push(`${count(e.people_served)} people served`);
  if (e.employees !== null) parts.push(`${count(e.employees)} workers`);
  if (e.monthly_revenue !== null) parts.push(`money in ${sbd(e.monthly_revenue)}`);
  if (e.monthly_costs !== null) parts.push(`money out ${sbd(e.monthly_costs)}`);
  if (e.students_enrolled !== null) parts.push(`${count(e.students_enrolled)} students`);
  if (e.tuition_paid !== null) parts.push(`tuition ${sbd(e.tuition_paid)}`);
  if (e.amount !== null) parts.push(`spent ${sbd(e.amount)}`);
  return parts.join(', ');
}
const heading = (e) => (e.record_type
  ? RECORD_LABELS[e.record_type === 'visit' && e.entry_type === 'business_metrics' ? 'visit_monthly' : e.record_type]
  : (ENTRY_TYPES[e.entry_type] || {}).label) || e.entry_type;

router.get('/', look, async (req, res, next) => {
  try {
    res.render('admin/projects', {
      title: 'Projects | SR&C staff', description: 'Every SR&C project and business.', noindex: true,
      projects: await projects.list(), canEdit: req.staffUser.role === 'admin', notice: NOTICES[req.query.notice] || null,
    });
  } catch (error) {
    next(error);
  }
});

async function form(res, { project = null, values, errors = {} }) {
  res.status(Object.keys(errors).length ? 422 : 200).render('admin/project-form', {
    title: `${project ? `Edit ${project.name}` : 'New project'} | SR&C staff`, description: 'Project details.', noindex: true,
    project, values, errors, pillars: await db('pillars').orderBy('sort_order').select('pillar_id', 'name'), kinds: projects.KINDS, stages: projects.STAGES,
  });
}

router.get('/new', admin, async (req, res, next) => {
  try {
    await form(res, { values: { kind: 'project', is_sample: false } });
  } catch (error) {
    next(error);
  }
});

router.post('/new', admin, async (req, res, next) => {
  try {
    const { values, errors } = await projects.check(req.body, FIELDS);
    if (Object.keys(errors).length) return form(res, { values: req.body, errors });
    let id;
    await db.transaction(async (trx) => {
      const [created] = await trx('projects').insert({ ...values, slug: await projects.slugFor(values.name, trx) }).returning(['project_id', 'slug']);
      id = created.project_id;
      await projects.audit(trx, req, 'project_created', id, { name: values.name, slug: created.slug, kind: values.kind });
    });
    res.redirect(`/admin/projects/${id}?notice=added`);
  } catch (error) {
    // Two people adding the same name at the same moment: ask them to try again.
    if (error.code === '23505') return form(res, { values: req.body, errors: { name: 'Another project was just added with this name. Save again.' } }).catch(next);
    next(error);
  }
});

router.get('/:id', look, async (req, res, next) => {
  try {
    const project = await projects.one(req.params.id);
    if (!project) return notFound(res);
    const reports = (await projects.recentReports(project.project_id)).map((e) => ({ ...e, heading: heading(e), summary: summary(e), review: REVIEW[e.review_status] }));
    res.render('admin/project', {
      title: `${project.name} | SR&C staff`, description: 'Project details and recent field reports.', noindex: true,
      project, reports, kinds: projects.KINDS, canEdit: req.staffUser.role === 'admin', notice: NOTICES[req.query.notice] || null,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/edit', admin, async (req, res, next) => {
  try {
    const project = await projects.one(req.params.id);
    if (!project) return notFound(res);
    await form(res, { project, values: project });
  } catch (error) {
    next(error);
  }
});

router.post('/:id', admin, async (req, res, next) => {
  try {
    const project = await projects.one(req.params.id);
    if (!project) return notFound(res);
    const { values, errors } = await projects.check(req.body, FIELDS);
    if (Object.keys(errors).length) return form(res, { project, values: req.body, errors });
    const changed = projects.changes(project, values);
    if (Object.keys(changed).length) {
      await db.transaction(async (trx) => {
        await trx('projects').where({ project_id: project.project_id }).update(values);
        await projects.audit(trx, req, 'project_updated', project.project_id, { name: values.name, changed });
      });
    }
    res.redirect(`/admin/projects/${project.project_id}?notice=saved`);
  } catch (error) {
    next(error);
  }
});

// Finished, or active again. The project and its reports stay as they are.
router.post(['/:id/finish', '/:id/reopen'], admin, async (req, res, next) => {
  try {
    const project = await projects.one(req.params.id);
    if (!project) return notFound(res);
    const finish = req.path.endsWith('/finish');
    if (finish !== Boolean(project.finished_on)) {
      await db.transaction(async (trx) => {
        await trx('projects').where({ project_id: project.project_id }).update({ finished_on: finish ? trx.raw('CURRENT_DATE') : null });
        await projects.audit(trx, req, finish ? 'project_finished' : 'project_reopened', project.project_id, { name: project.name });
      });
    }
    res.redirect(`/admin/projects/${project.project_id}?notice=${finish ? 'finished' : 'reopened'}`);
  } catch (error) {
    next(error);
  }
});

// Deleting asks for the password again, like deleting in Data Tables. A
// project with field reports or a university problem cannot be deleted: its
// reports feed the public numbers. The page offers "finished" instead.
async function deletePage(res, project, error = '') {
  res.status(error ? 409 : 200).render('admin/project-delete', {
    title: `Delete ${project.name} | SR&C staff`, description: 'Confirm deleting a project.', noindex: true,
    project, linked: await projects.linked(project.project_id), error,
  });
}

router.get('/:id/delete', admin, reauth.requireRecentPassword, async (req, res, next) => {
  try {
    const project = await projects.one(req.params.id);
    if (!project) return notFound(res);
    await deletePage(res, project);
  } catch (error) {
    next(error);
  }
});

router.post('/:id/delete', admin, reauth.requireRecentPassword, async (req, res, next) => {
  let project;
  try {
    project = await projects.one(req.params.id);
    if (!project) return notFound(res);
    if ((await projects.linked(project.project_id)).any) return deletePage(res, project, 'This project has records linked to it, so it was not deleted.');
    await db.transaction(async (trx) => {
      const { status, ...row } = project;
      await trx('projects').where({ project_id: project.project_id }).del();
      // The whole record goes in the log, so a mistake can be put back by hand.
      await projects.audit(trx, req, 'project_deleted', project.project_id, { name: project.name, record: row });
    });
    res.redirect('/admin/projects?notice=deleted');
  } catch (error) {
    // 23503: a record in another table still points at this project.
    if (error.code === '23503' && project) return deletePage(res, project, 'This project has records linked to it, so it was not deleted.').catch(next);
    next(error);
  }
});

module.exports = router;
