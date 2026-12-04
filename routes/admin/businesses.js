// Businesses (/admin/businesses): how each SR&C business is doing and how
// close it is to covering its own costs. Editors and admins may look; only
// admins edit a profile.
//
// Every figure comes from services/results.js, the same place the public
// business pages read: the latest APPROVED monthly report for each business.
// There is no field here for money or headcount. To change a number, staff
// send a field report and approve it in the Review Queue.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const results = require('../../services/results');
const projects = require('../../services/projectAdmin');

const router = express.Router();
const look = staffAuth.requireRole('viewer'); // Why: Every role may look (Kyle, 3 Dec 2026).
const admin = staffAuth.requireRole('admin');

// What the public business page shows that staff can change here.
const FIELDS = ['name', 'description', 'stage', 'start_date'];

// The list. The figures come straight from results.businesses(), so staff
// see the same numbers the public business pages show.
router.get('/', look, async (req, res, next) => {
  try {
    const businesses = (await results.businesses()).map((b) => ({ ...b, status: projects.statusOf(b) }));
    res.render('admin/businesses', {
      title: 'Businesses | SR&C staff', description: 'How each SR&C business is doing.', noindex: true,
      businesses, canEdit: req.staffUser.role === 'admin', notice: req.query.notice === 'saved' ? 'Saved.' : null,
    });
  } catch (error) {
    next(error);
  }
});

// Reads the row and refuses one that is not a business, so this form cannot
// be used to edit an ordinary project.
async function load(req, res) {
  const business = await projects.one(req.params.id);
  if (business && business.kind === 'business') return business;
  res.status(404).render('public/message', { title: 'Not found', description: 'That business does not exist.', noindex: true, heading: 'Business not found', body: 'Go back to Businesses and choose one from the list.' });
  return null;
}

// The edit form. A refused save comes back with 422 and what the person typed.
const form = (res, business, values, errors = {}) => res.status(Object.keys(errors).length ? 422 : 200).render('admin/business-form', {
  title: `Edit ${business.name} | SR&C staff`, description: 'Business profile.', noindex: true, business, values, errors, stages: projects.STAGES,
});

// Admins only: opening the form is the first step of changing a profile.
router.get('/:id/edit', admin, async (req, res, next) => {
  try {
    const business = await load(req, res);
    if (business) form(res, business, business);
  } catch (error) {
    next(error);
  }
});

// Save a profile. FIELDS limits what can change. The update and its audit
// row are saved together, and a save that changed nothing writes nothing.
router.post('/:id', admin, async (req, res, next) => {
  try {
    const business = await load(req, res);
    if (!business) return;
    const { values, errors } = await projects.check(req.body, FIELDS);
    if (Object.keys(errors).length) return form(res, business, req.body, errors);
    const changed = projects.changes(business, values);
    if (Object.keys(changed).length) {
      await db.transaction(async (trx) => {
        await trx('projects').where({ project_id: business.project_id }).update(values);
        await projects.audit(trx, req, 'business_updated', business.project_id, { name: values.name, changed });
      });
    }
    res.redirect('/admin/businesses?notice=saved');
  } catch (error) {
    next(error);
  }
});

module.exports = router;
