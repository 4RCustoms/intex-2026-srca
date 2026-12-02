// Adds a stage to each business, so the site can tell a confirmed pilot
// ("6-month pilot, starting soon") from one SRCA is still discussing
// ("Possible pilot"), and adds the HER Project as a possible pilot.
// Done as a migration, not only a seed change, so the shared database gets it
// without re-seeding, which would wipe real inquiries.
//
// HER Project facts are from SRCA's slides: a possible pilot with World
// Vision in Makira Province. No start date, staff or money figures exist yet,
// so none are entered. The map point is a placeholder (is_sample) at
// Kirakira, Makira's main town, until SRCA confirms a site.

const HER = {
  slug: 'her-project',
  name: 'HER Project',
  kind: 'business',
  stage: 'possible',
  province: 'Makira',
  latitude: -10.45,
  longitude: 161.92,
  start_date: null,
  is_sample: true,
  description: 'A possible pilot with World Vision: women make and sell reusable sanitary pads, alongside menstrual health education for girls.',
};

exports.up = async (knex) => {
  // Null for projects, which are not businesses and have no stage.
  await knex.schema.alterTable('projects', (t) => {
    t.string('stage', 20);
  });
  await knex('projects').where('kind', 'business').whereNull('start_date').update({ stage: 'planned' });
  await knex('projects').where('kind', 'business').whereNotNull('start_date').update({ stage: 'running' });

  // A fresh database has no pillars until the seed runs; the seed adds HER then.
  const pillar = await knex('pillars').where({ slug: 'job-creation' }).first('pillar_id');
  if (pillar) await knex('projects').insert({ ...HER, pillar_id: pillar.pillar_id }).onConflict('slug').ignore();
};

exports.down = async (knex) => {
  await knex('projects').where({ slug: HER.slug, is_sample: true }).del();
  await knex.schema.alterTable('projects', (t) => {
    t.dropColumn('stage');
  });
};
