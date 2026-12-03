// SAMPLE DATA. We cannot reach the client this week, so every project,
// business and number below is invented and flagged is_sample. The three
// pillars are real (from the project brief). Replace before launch.

const { randomUUID } = require('crypto');

exports.seed = async (knex) => {
  await knex.raw(
    'TRUNCATE donations, university_problems, inquiry_support_types, inquiry_pillars, inquiries, contacts, field_entries, projects, pillars RESTART IDENTITY CASCADE'
  );

  const pillars = await knex('pillars')
    .insert([
      {
        slug: 'education',
        name: 'Education',
        sort_order: 1,
        summary: 'Keeping children in school and teaching adults skills they can use at work.',
        goal: 'Every child in the communities we work with finishes primary school.',
      },
      {
        slug: 'basic-needs',
        name: 'Basic human needs',
        sort_order: 2,
        summary: 'Clean water and safe homes, built and looked after by the people who live there.',
        goal: 'Clean water within a short walk of every home in the villages we serve.',
      },
      {
        slug: 'job-creation',
        name: 'Job creation',
        sort_order: 3,
        summary: 'Small businesses that hire local people, so they can later run their own.',
        goal: 'Each business covers its own costs and is run by local staff.',
      },
    ])
    .returning(['pillar_id', 'slug']);
  const pillarId = Object.fromEntries(pillars.map((p) => [p.slug, p.pillar_id]));

  const projects = await knex('projects')
    .insert([
      // SRCA's two planned businesses, from its Context for BYU IS Students
      // slides (November 2026). Names and plans are real; the provinces and
      // map points are placeholders (is_sample) until SRCA confirms sites.
      // They have no start date and no monthly figures yet: both are pilots.
      // The HER Project is only a possible pilot (with World Vision), so its
      // stage is 'possible'; Kirakira is a placeholder map point.
      { slug: 'cafe-shave-ice-shop', name: 'Café and Shave Ice Shop', kind: 'business', stage: 'planned', pillar_id: pillarId['job-creation'], province: 'Honiara', latitude: -9.4333, longitude: 159.95, start_date: null, is_sample: true, description: 'A 6-month pilot café and shave ice shop led by the SR&C women’s team, in a location outside the hotels.' },
      { slug: 'farming-and-gardens', name: 'Farming and Gardens', kind: 'business', stage: 'planned', pillar_id: pillarId['job-creation'], province: 'Guadalcanal', latitude: -9.5, longitude: 160.05, start_date: null, is_sample: true, description: 'A 6-month pilot raising chickens and pigs and growing crops to sell in local markets, where demand for poultry is high.' },
      { slug: 'her-project', name: 'HER Project', kind: 'business', stage: 'possible', pillar_id: pillarId['job-creation'], province: 'Makira', latitude: -10.45, longitude: 161.92, start_date: null, is_sample: true, description: 'A possible pilot with World Vision: women make and sell reusable sanitary pads, alongside menstrual health education for girls.' },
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
    entry('malaita-rain-tanks', 'people_served', '2026-11-20', { people_served: 340, note: 'Two tanks finished at Fiu.' }),
    entry('guadalcanal-school-kits', 'story', '2026-11-12', { story_title: 'Ready on the first day', note: 'Kits handed out at three schools before the new term.' }),
    // Sample success stories. They name no one: real stories will need a
    // consent record before they are published.
    entry('guadalcanal-school-kits', 'story', '2026-10-02', { story_title: 'Back in class after two years', note: 'A 13-year-old girl in north Guadalcanal stopped going to school when her family could not pay the fees. SR&C now pays her tuition and gave her a uniform and books. She started Form 1 this year and walks to school with her younger brother.' }),
    entry('malaita-rain-tanks', 'story', '2026-11-05', { story_title: 'Water at the meeting house', note: 'Families in Fiu used to carry water from a stream 40 minutes away. The new tank at the meeting house fills in the rainy season, and a local crew of four cleans the gutters and checks the tap each month.' }),
    // The pilots have no monthly figures yet; a planning visit puts each on the map.
    entry('cafe-shave-ice-shop', 'visit', '2026-11-24', { note: 'Planning the 6-month pilot with the SR&C women’s team.' }),
    entry('farming-and-gardens', 'visit', '2026-11-26', { note: 'Planning the 6-month pilot: chickens, pigs and crops for local markets.' }),
    // Pending stories must NOT appear on the stories page.
    entry('farming-and-gardens', 'story', '2026-11-26', { story_title: 'Not yet approved', note: 'This story is waiting for review.' }, 'pending'),
    entry('malaita-rain-tanks', 'people_served', '2026-10-14', { people_served: 215 }),
    entry('guadalcanal-school-kits', 'people_served', '2026-11-18', { people_served: 128 }),
    entry('guadalcanal-school-kits', 'school_report', '2026-07-24', { students_enrolled: 112, tuition_paid: 33600 }),
    entry('guadalcanal-school-kits', 'school_report', '2026-11-18', { students_enrolled: 128, tuition_paid: 38400 }),
    // Pending entries must NOT appear in public numbers. This row proves it.
    entry('guadalcanal-school-kits', 'people_served', '2026-11-29', { people_served: 999 }, 'pending'),
    entry('guadalcanal-school-kits', 'school_report', '2026-11-29', { students_enrolled: 999, tuition_paid: 999999 }, 'pending'),
  ]);

  // Sample gifts for the Accountability dashboard. Amounts are invented and
  // flagged is_sample, so the page labels them; givers are only a kind, never
  // a name (see the donations migration).
  const gift = (received_on, amount_usd, source_type, slug = null) => ({
    received_on, amount_usd, source_type, pillar_id: slug ? pillarId[slug] : null, is_sample: true,
  });
  await knex('donations').insert([
    gift('2025-09-15', 5000, 'foundation'),
    gift('2025-11-03', 750, 'individual', 'education'),
    gift('2026-01-20', 6000, 'foundation', 'basic-needs'),
    gift('2026-03-08', 1200, 'business', 'job-creation'),
    gift('2026-05-14', 400, 'individual'),
    gift('2026-07-01', 4500, 'foundation', 'education'),
    gift('2026-08-22', 250, 'individual', 'basic-needs'),
    gift('2026-10-10', 2000, 'other', 'job-creation'),
    gift('2026-11-05', 900, 'individual', 'education'),
  ]);

  await knex('university_problems').insert([
    { slug: 'rain-tank-first-flush', title: 'A first-flush filter local crews can build', pillar_id: pillarId['basic-needs'], project_id: projectId['malaita-rain-tanks'], posted_on: '2026-11-02', is_sample: true, skills: 'Civil or mechanical engineering, water quality', description: 'Design a filter that keeps the first, dirtiest rain out of a tank, using parts sold in Auki and tools the crew already has.' },
    { slug: 'pilot-market-plan', title: 'What to raise and grow for local markets', pillar_id: pillarId['job-creation'], project_id: projectId['farming-and-gardens'], posted_on: '2026-11-09', is_sample: true, skills: 'Agriculture, business planning, data analysis', description: 'Use local market prices to plan how many chickens and pigs and which crops the farming pilot should start with.' },
    { slug: 'school-attendance-records', title: 'Paper attendance records teachers will keep', pillar_id: pillarId['education'], project_id: projectId['guadalcanal-school-kits'], posted_on: '2026-11-16', is_sample: true, skills: 'Education, information systems', description: 'Design a simple attendance sheet and monthly summary that teachers can fill in quickly and staff can enter in the field app.' },
  ]);

  // Sample applications on the university board (staff area /admin/university),
  // so the Applications and Scoring tabs have something to show. The table is
  // emptied by the TRUNCATE above, through university_problems.
  const problemId = Object.fromEntries((await knex('university_problems').select('problem_id', 'slug')).map((r) => [r.slug, r.problem_id]));
  await knex('university_applications').insert([
    { problem_id: problemId['rain-tank-first-flush'], team_name: 'Sample Team Alpha', university: 'Sample University', contact_name: 'Sample Contact One', contact_email: 'team-alpha@example.org', is_sample: true, members: 'Four final-year civil engineering students and a faculty adviser.', proposal: 'Sample application. Build and test three filter designs from parts sold in Auki, then write a one-page build guide for local crews.' },
    { problem_id: problemId['rain-tank-first-flush'], team_name: 'Sample Team Beta', university: 'Sample Institute of Technology', contact_name: 'Sample Contact Two', contact_email: 'team-beta@example.org', is_sample: true, members: 'Three mechanical engineering students.', proposal: 'Sample application. Model first-flush volumes for typical roof sizes and design one filter with no moving parts.' },
    { problem_id: problemId['pilot-market-plan'], team_name: 'Sample Team Gamma', university: 'Sample State University', contact_name: 'Sample Contact Three', contact_email: 'team-gamma@example.org', is_sample: true, members: 'Two agribusiness students and two data analytics students.', proposal: 'Sample application. Compare a year of market prices with growing costs and recommend five crops for the pilot gardens.' },
  ]);
};
