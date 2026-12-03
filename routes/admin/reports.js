// Impact: Reports (/admin/reports). A summary to share with donors, funders
// and the board: choose a period and a pillar or project, read the page, then
// print it (the browser saves a PDF) or download the CSV.
// Figures come from services/results.js through services/impactReport.js, so
// only approved entries count. A report holds totals and project names only:
// no name of a person served is read here, so none can reach a page or a file.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const results = require('../../services/results');
const impact = require('../../services/impactReport');

const router = express.Router();
const admin = staffAuth.requireRole('admin');
const STORIES_SHOWN = 3;

// One CSV cell: quoted, with quotes doubled.
function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  // Why: A cell starting with = + - or @ could run as a formula in a spreadsheet.
  const safe = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

// What the report covers: everything, one pillar ("pillar:2") or one project
// ("project:5"). Only a pillar or project that exists is accepted.
async function readChoice(query) {
  const period = impact.readPeriod(query);
  const [pillars, projects, years] = await Promise.all([
    impact.pillars(),
    db('projects').select('project_id', 'name', 'pillar_id').orderBy('name'),
    results.years(),
  ]);
  const [kind, id] = String(query.covers || '').split(':');
  const pillar = kind === 'pillar' ? pillars.find((p) => String(p.pillar_id) === id) : null;
  const project = kind === 'project' ? projects.find((p) => String(p.project_id) === id) : null;
  return {
    period, pillars, projects, years,
    pillarId: pillar ? pillar.pillar_id : null,
    opts: project ? { ...period.opts, projectId: project.project_id } : period.opts,
    covers: pillar ? `pillar:${pillar.pillar_id}` : project ? `project:${project.project_id}` : '',
    coversLabel: pillar ? pillar.name : project ? project.name : 'All pillars',
  };
}

// The totals, then the same figures for each project they cover.
async function build(choice) {
  const [totals, covered] = await Promise.all([
    impact.summary(choice.pillarId, choice.opts),
    results.projectsCovered(choice.pillarId, choice.opts),
  ]);
  const projects = [];
  for (const p of covered) {
    projects.push({ ...p, reports: Number(p.reports), figures: await impact.summary(null, { ...choice.period.opts, projectId: p.project_id }) });
  }
  return { totals, projects };
}

const queryOf = (choice) => new URLSearchParams(Object.entries({ ...choice.period.raw, covers: choice.covers }).filter(([, v]) => v)).toString();

router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const choice = await readChoice(req.query);
    const report = await build(choice);
    // Titles of approved stories in the period. They are already public on the site.
    const stories = results.stories().limit(STORIES_SHOWN);
    if (choice.pillarId) stories.where('p.pillar_id', choice.pillarId);
    if (choice.opts.projectId) stories.where('e.project_id', choice.opts.projectId);
    if (choice.opts.from) stories.where('e.entry_date', '>=', choice.opts.from);
    if (choice.opts.to) stories.where('e.entry_date', '<=', choice.opts.to);
    res.set('Cache-Control', 'no-store');
    res.render('admin/reports', {
      title: 'Reports | SR&C staff', description: 'Impact summaries to share with donors.', noindex: true,
      choice, report, stories: await stories, query: queryOf(choice), sbd: impact.sbd,
      madeOn: new Date(),
    });
  } catch (err) {
    next(err);
  }
});

// The same report as a spreadsheet: one row per project, then the totals.
router.get('/export.csv', admin, async (req, res, next) => {
  try {
    const choice = await readChoice(req.query);
    const { totals, projects } = await build(choice);
    const headings = ['Period', 'Project', 'Pillar', 'Sample data', 'Reports approved', 'People served', 'Students enrolled', 'People employed', ...impact.SPENDING.map(([, label]) => `${label} (SBD)`), 'Total spending (SBD)'];
    const cells = (f) => [f.approvedReports, f.peopleServed, f.studentsEnrolled, f.peopleEmployed, ...f.spending.map((s) => s.amount.toFixed(2)), f.spendingTotal.toFixed(2)];
    const lines = [headings.map(csvCell).join(',')];
    projects.forEach((p) => lines.push([choice.period.label, p.name, p.pillar_name, p.is_sample ? 'Yes' : 'No', ...cells(p.figures)].map(csvCell).join(',')));
    lines.push([choice.period.label, `Total: ${choice.coversLabel}`, '', totals.sample ? 'Yes' : 'No', ...cells(totals)].map(csvCell).join(','));
    // Why: Every download is recorded, before the file is sent.
    await db('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'impact_report_export', target_type: 'impact_report', details: JSON.stringify({ row_count: projects.length, filters: `${choice.period.label}, ${choice.coversLabel}` }) });
    const name = `srca-impact-${`${choice.period.label}-${choice.coversLabel}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.csv`;
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'text/csv; charset=utf-8').attachment(name).send(`﻿${lines.join('\r\n')}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
