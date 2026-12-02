// Replaces the three made-up sample businesses with SRCA's two real pilots on
// a database that was seeded before Brook's change (29aa6f5). Production was
// seeded once, early, and seeds never re-run there, so it still listed a
// "Honiara Bakery" that does not exist.
//
// Safe by design:
// - Does nothing unless an old sample business is present, so a fresh
//   database (migrate, then seed) is untouched and the seed still works.
// - Touches only rows marked is_sample, and only these three slugs.
// - Adds the pilots only if they are missing.

const OLD = ['honiara-bakery', 'auki-sewing-workshop', 'gizo-boat-repair'];

exports.up = async (knex) => {
  const old = await knex('projects').whereIn('slug', OLD).where('is_sample', true).select('project_id', 'pillar_id');
  if (!old.length) return;

  const pillarId = old[0].pillar_id; // all three were job-creation businesses
  const pilots = [
    { slug: 'cafe-shave-ice-shop', name: 'Café and Shave Ice Shop', kind: 'business', pillar_id: pillarId, province: 'Honiara', latitude: -9.4333, longitude: 159.95, start_date: null, is_sample: true, description: 'A 6-month pilot run by the SRCA women’s team: a small café with shave ice, planned to employ local women and fund SRCA’s work.' },
    { slug: 'farming-and-gardens', name: 'Farming and Gardens', kind: 'business', pillar_id: pillarId, province: 'Guadalcanal', latitude: -9.5, longitude: 160.05, start_date: null, is_sample: true, description: 'A 6-month pilot raising chickens and pigs and growing crops for local markets.' },
  ];

  // Use the seed's wording when it has it, so the live site matches the code.
  try {
    const seedText = require('fs').readFileSync(require('path').join(__dirname, '../seeds/01_sample_data.js'), 'utf8');
    for (const pilot of pilots) {
      const match = seedText.match(new RegExp(`slug: '${pilot.slug}'[^\\n]*?description: '((?:[^'\\\\]|\\\\.)*)'`));
      if (match) pilot.description = match[1].replace(/\\'/g, "'");
    }
  } catch (error) {
    // Keep the descriptions above.
  }

  await knex.transaction(async (trx) => {
    for (const pilot of pilots) {
      const inserted = await trx('projects').insert(pilot).onConflict('slug').ignore().returning('project_id');
      // A planning visit puts each pilot on the impact map, as in the seed.
      if (inserted.length) {
        await trx('field_entries').insert({
          entry_id: knex.raw('gen_random_uuid()'),
          project_id: inserted[0].project_id ?? inserted[0],
          entry_type: 'visit',
          entry_date: pilot.slug === 'cafe-shave-ice-shop' ? '2026-11-24' : '2026-11-26',
          review_status: 'approved',
          note: pilot.slug === 'cafe-shave-ice-shop' ? 'Planning the 6-month pilot with the SRCA women’s team.' : 'Planning the 6-month pilot: chickens, pigs and crops for local markets.',
        });
      }
    }
    const ids = old.map((p) => p.project_id);
    await trx('university_problems').whereIn('project_id', ids).where('is_sample', true).del();
    await trx('university_problems').whereIn('project_id', ids).update({ project_id: null });
    await trx('field_entries').whereIn('project_id', ids).del(); // field_photos go with them (cascade)
    await trx('projects').whereIn('project_id', ids).del();
  });
};

// The old rows were made-up sample data, so they are not put back.
exports.down = async () => {};
