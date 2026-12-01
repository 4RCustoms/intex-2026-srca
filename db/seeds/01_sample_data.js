// SAMPLE DATA. We cannot reach the client this week, so every project,
// business and number below is invented and flagged is_sample. The three
// pillars are real (from the project brief). Replace before launch.

const { randomUUID } = require('crypto');

exports.seed = async (knex) => {
  await knex.raw(
    'TRUNCATE university_problems, inquiry_support_types, inquiry_pillars, inquiries, contacts, field_entries, projects, pillars RESTART IDENTITY CASCADE'
  );

  const pillars = await knex('pillars')
    .insert([
      {
        slug: 'education',
        name: 'Education',
        sort_order: 1,
        summary: 'Keeping children in school and helping adults learn skills they can use at work.',
        goal: 'Every child in the communities we work with finishes primary school.',
      },
      {
        slug: 'basic-needs',
        name: 'Basic human needs',
        sort_order: 2,
        summary: 'Clean water and safe shelter, built and maintained by people who live there.',
        goal: 'Clean water within a short walk of every home in the villages we serve.',
      },
      {
        slug: 'job-creation',
        name: 'Job creation',
        sort_order: 3,
        summary: 'We start small businesses and hire community members, so people learn to hold a job before running a business of their own.',
        goal: 'Each business covers its own costs and is run by local staff.',
      },
    ])
    .returning(['pillar_id', 'slug']);
  const pillarId = Object.fromEntries(pillars.map((p) => [p.slug, p.pillar_id]));

  const projects = await knex('projects')
    .insert([
      { slug: 'honiara-bakery', name: 'Honiara Bakery', kind: 'business', pillar_id: pillarId['job-creation'], province: 'Honiara', latitude: -9.4333, longitude: 159.95, start_date: '2025-06-02', is_sample: true, description: 'Bakes bread and buns each morning for shops and schools in Honiara.' },
      { slug: 'auki-sewing-workshop', name: 'Auki Sewing Workshop', kind: 'business', pillar_id: pillarId['job-creation'], province: 'Malaita', latitude: -8.7676, longitude: 160.6978, start_date: '2025-08-18', is_sample: true, description: 'Sews school uniforms and repairs clothing for families in Auki.' },
      { slug: 'gizo-boat-repair', name: 'Gizo Boat Repair', kind: 'business', pillar_id: pillarId['job-creation'], province: 'Western', latitude: -8.1033, longitude: 156.8419, start_date: '2025-10-06', is_sample: true, description: 'Repairs outboard motors and fibreglass boats used for fishing and transport.' },
      { slug: 'malaita-rain-tanks', name: 'Malaita rain tanks', kind: 'project', pillar_id: pillarId['basic-needs'], province: 'Malaita', latitude: -8.95, longitude: 160.75, start_date: '2025-05-12', is_sample: true, description: 'Rainwater tanks installed at village meeting houses and maintained by a local crew.' },
      { slug: 'guadalcanal-school-kits', name: 'Guadalcanal school kits', kind: 'project', pillar_id: pillarId['education'], province: 'Guadalcanal', latitude: -9.58, longitude: 160.15, start_date: '2025-07-01', is_sample: true, description: 'Books, uniforms and fees support so children start the school year ready.' },
    ])
    .returning(['project_id', 'slug']);
  const projectId = Object.fromEntries(projects.map((p) => [p.slug, p.project_id]));

  const entry = (slug, entry_type, entry_date, fields, review_status = 'approved') => ({
    entry_id: randomUUID(),
    project_id: projectId[slug],
    entry_type,
    entry_date,
    review_status,
    ...fields,
  });

  await knex('field_entries').insert([
    entry('honiara-bakery', 'business_metrics', '2026-10-31', { employees: 9, hours_worked: 1310, monthly_revenue: 41200, monthly_costs: 44100 }),
    entry('honiara-bakery', 'business_metrics', '2026-11-28', { employees: 11, hours_worked: 1540, monthly_revenue: 46800, monthly_costs: 45900 }),
    entry('auki-sewing-workshop', 'business_metrics', '2026-11-27', { employees: 6, hours_worked: 780, monthly_revenue: 18500, monthly_costs: 23700 }),
    entry('gizo-boat-repair', 'business_metrics', '2026-11-25', { employees: 4, hours_worked: 560, monthly_revenue: 22300, monthly_costs: 39800 }),
    entry('malaita-rain-tanks', 'people_served', '2026-11-20', { people_served: 340, note: 'Two tanks finished at Fiu.' }),
    entry('guadalcanal-school-kits', 'story', '2026-11-12', { story_title: 'Ready on the first day', note: 'Kits handed out at three schools before the new term.' }),
    // Sample success stories. They name no one: real stories will need a
    // consent record before they are published.
    entry('guadalcanal-school-kits', 'story', '2026-10-02', { story_title: 'Back in class after two years', note: 'A 13-year-old girl in north Guadalcanal stopped going to school when her family could not pay the fees. SRCA now pays her tuition and gave her a uniform and books. She started Form 1 this year and walks to school with her younger brother.' }),
    entry('malaita-rain-tanks', 'story', '2026-11-05', { story_title: 'Water at the meeting house', note: 'Families in Fiu used to carry water from a stream 40 minutes away. The new tank at the meeting house fills in the rainy season, and a local crew of four cleans the gutters and checks the tap each month.' }),
    entry('honiara-bakery', 'story', '2026-09-30', { story_title: 'From trainee to shift lead', note: 'A young man who joined Honiara Bakery as a trainee in 2025 now opens the bakery at 4 AM, runs the ovens and trains new staff.' }),
    entry('auki-sewing-workshop', 'story', '2026-11-20', { story_title: 'School uniforms made in Auki', note: 'The workshop made 300 school uniforms for the new term, so families in Auki no longer wait for uniforms to arrive from Honiara.' }),
    // Pending stories must NOT appear on the stories page.
    entry('gizo-boat-repair', 'story', '2026-11-26', { story_title: 'Not yet approved', note: 'This story is waiting for review.' }, 'pending'),
    entry('malaita-rain-tanks', 'people_served', '2026-10-14', { people_served: 215 }),
    entry('guadalcanal-school-kits', 'people_served', '2026-11-18', { people_served: 128 }),
    entry('guadalcanal-school-kits', 'school_report', '2026-07-24', { students_enrolled: 112, tuition_paid: 33600 }),
    entry('guadalcanal-school-kits', 'school_report', '2026-11-18', { students_enrolled: 128, tuition_paid: 38400 }),
    // Pending entries must NOT appear in public numbers. This row proves it.
    entry('guadalcanal-school-kits', 'people_served', '2026-11-29', { people_served: 999 }, 'pending'),
    entry('guadalcanal-school-kits', 'school_report', '2026-11-29', { students_enrolled: 999, tuition_paid: 999999 }, 'pending'),
  ]);

  await knex('university_problems').insert([
    { slug: 'rain-tank-first-flush', title: 'A first-flush filter local crews can build', pillar_id: pillarId['basic-needs'], project_id: projectId['malaita-rain-tanks'], posted_on: '2026-11-02', is_sample: true, skills: 'Civil or mechanical engineering, water quality', description: 'Design a filter that keeps the first, dirtiest rain out of a tank, using parts sold in Auki and tools the crew already has.' },
    { slug: 'bakery-delivery-routes', title: 'Morning delivery routes for the bakery', pillar_id: pillarId['job-creation'], project_id: projectId['honiara-bakery'], posted_on: '2026-11-09', is_sample: true, skills: 'Operations, supply chain, data analysis', description: 'Plan delivery routes and order sizes so bread reaches shops and schools by 7 AM with less fuel.' },
    { slug: 'school-attendance-records', title: 'Paper attendance records teachers will keep', pillar_id: pillarId['education'], project_id: projectId['guadalcanal-school-kits'], posted_on: '2026-11-16', is_sample: true, skills: 'Education, information systems', description: 'Design a simple attendance sheet and monthly summary that teachers can fill in quickly and staff can enter in the field app.' },
  ]);
};
