const db = require('../db/knex');

// Public numbers are always calculated here from APPROVED field entries.
// Nobody types a result into a page, so a figure can be traced to its entries.

// A business reports its headcount every month. Adding the months together
// would count the same people many times, so we take only the most recent
// approved report for each business.
function latestBusinessMetrics() {
  return db('field_entries as e')
    .distinctOn('e.project_id')
    .select('e.project_id', 'e.employees', 'e.hours_worked', 'e.monthly_revenue', 'e.entry_date')
    .where({ 'e.review_status': 'approved', 'e.entry_type': 'business_metrics' })
    .orderBy([{ column: 'e.project_id' }, { column: 'e.entry_date', order: 'desc' }]);
}

// Headline results, for the whole organisation or for one pillar.
async function headline(pillarId) {
  const scope = (query) => (pillarId ? query.where('p.pillar_id', pillarId) : query);

  const served = await scope(
    db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where({ 'e.review_status': 'approved', 'e.entry_type': 'people_served' })
      .sum({ total: 'e.people_served' })
      .first()
  );

  const employed = await scope(
    db.from(latestBusinessMetrics().as('m'))
      .join('projects as p', 'p.project_id', 'm.project_id')
      .sum({ total: 'm.employees' })
      .count({ businesses: 'm.project_id' })
      .first()
  );

  const asOf = await scope(
    db('field_entries as e')
      .join('projects as p', 'p.project_id', 'e.project_id')
      .where('e.review_status', 'approved')
      .max({ date: 'e.entry_date' })
      .first()
  );

  return {
    peopleServed: Number(served.total || 0),
    peopleEmployed: Number(employed.total || 0),
    businesses: Number(employed.businesses || 0),
    asOf: asOf.date,
  };
}

// Every SR&C business with its latest approved figures (null until a report
// has been approved).
function businesses() {
  return db('projects as p')
    .leftJoin(latestBusinessMetrics().as('m'), 'm.project_id', 'p.project_id')
    .where('p.kind', 'business')
    .select('p.*', 'm.employees', 'm.hours_worked', 'm.monthly_revenue', 'm.entry_date as reported_on')
    .orderBy('p.start_date');
}

module.exports = { headline, businesses };
