// Extra SAMPLE rows that go only into db/srca.sql (tools/export-sql.js), so the
// IS 402 script shows data in every main table: staff, the CRM, the page
// editor, consent and the change logs. The app's own seed is not changed.
//
// Everything is invented: names are made up, emails use example.org (a domain
// reserved for examples), and the two staff accounts have no password or
// authenticator, so they can never sign in.
module.exports = async function addSampleRows(knex) {
  const [admin, editor] = await knex('staff_users').insert([
    { email: 'sample.admin@example.org', full_name: 'Sample Admin', password_hash: 'not-set', role: 'admin', totp_enabled: false },
    { email: 'sample.editor@example.org', full_name: 'Sample Editor', password_hash: 'not-set', role: 'editor', totp_enabled: false },
  ]).returning('staff_user_id').then((rows) => rows.map((r) => r.staff_user_id));

  const pillar = Object.fromEntries((await knex('pillars').select('slug', 'pillar_id')).map((p) => [p.slug, p.pillar_id]));

  const [ana, ben, cara] = await knex('contacts').insert([
    { email: 'ana.sample@example.org', full_name: 'Ana Sample', organization: 'Sample Family Foundation', country: 'United States', state_region: 'Utah', newsletter_opt_in: true },
    { email: 'ben.sample@example.org', full_name: 'Ben Sample', organization: 'Sample University', country: 'United States', state_region: 'Utah' },
    { email: 'cara.sample@example.org', full_name: 'Cara Sample', country: 'Solomon Islands', state_region: 'Guadalcanal' },
  ]).returning('contact_id').then((rows) => rows.map((r) => r.contact_id));

  const inquiries = await knex('inquiries').insert([
    { contact_id: ana, inquiry_type: 'donor', giving_range: '1000_4999', message: 'SAMPLE: We would like to fund school fees for a term.', consent_to_contact: true, source_page: '/get-involved', status: 'in_conversation', owner_user_id: admin },
    { contact_id: ben, inquiry_type: 'university', university_program: 'Information Systems', message: 'SAMPLE: Could our students build a project for SR&C?', consent_to_contact: true, source_page: '/university-projects', status: 'contacted', owner_user_id: editor },
    { contact_id: cara, inquiry_type: 'volunteer', message: 'SAMPLE: I can help on weekends in Honiara.', consent_to_contact: true, source_page: '/contact', status: 'new' },
    { contact_id: ana, inquiry_type: 'funder', message: 'SAMPLE: A second, older request from the same person, closed.', consent_to_contact: true, source_page: '/contact', status: 'closed', owner_user_id: admin, archived_at: knex.fn.now(), archived_by_user_id: admin },
  ]).returning('inquiry_id').then((rows) => rows.map((r) => r.inquiry_id));

  await knex('inquiry_pillars').insert([
    { inquiry_id: inquiries[0], pillar_id: pillar.education },
    { inquiry_id: inquiries[1], pillar_id: pillar['job-creation'] },
    { inquiry_id: inquiries[1], pillar_id: pillar.education },
    { inquiry_id: inquiries[2], pillar_id: pillar['basic-needs'] },
  ]);
  await knex('inquiry_support_types').insert([
    { inquiry_id: inquiries[0], support_type: 'funding' },
    { inquiry_id: inquiries[1], support_type: 'student_projects' },
    { inquiry_id: inquiries[1], support_type: 'mentoring' },
    { inquiry_id: inquiries[2], support_type: 'in_kind' },
  ]);
  await knex('inquiry_notes').insert([
    { inquiry_id: inquiries[0], author_user_id: admin, body: 'SAMPLE: Called Ana; sending the education budget.' },
    { inquiry_id: inquiries[1], author_user_id: editor, body: 'SAMPLE: Shared the project board link.' },
    { inquiry_id: inquiries[1], author_user_id: editor, body: 'SAMPLE: Duplicate note, archived.', archived_at: knex.fn.now(), archived_by_user_id: admin },
  ]);
  await knex('inquiry_additional_contacts').insert([
    { inquiry_id: inquiries[1], full_name: 'Dee Sample', email: 'dee.sample@example.org', organization: 'Sample University', contact_role: 'Faculty advisor' },
  ]);

  const [category] = await knex('cms_categories').insert({ slug: 'sample-news', name: 'Sample news' }).returning('category_id').then((rows) => rows.map((r) => r.category_id));
  const blocks = JSON.stringify([{ id: 'sample-block-1', type: 'text', data: { html: '<p>SAMPLE post written in the page editor.</p>' } }]);
  const [post] = await knex('cms_entries').insert({ type: 'post', slug: 'sample-post', title: 'Sample post', status: 'published', draft_blocks: blocks, published_blocks: blocks, excerpt: 'A SAMPLE blog post.', author_staff_id: editor, published_at: knex.fn.now() }).returning('entry_id').then((rows) => rows.map((r) => r.entry_id));
  await knex('cms_entry_categories').insert({ entry_id: post, category_id: category });
  await knex('cms_revisions').insert({ entry_id: post, snapshot: JSON.stringify({ title: 'Sample post', blocks: JSON.parse(blocks) }), note: 'Published', created_by: editor });

  const story = await knex('field_entries').where({ entry_type: 'story' }).first('entry_id');
  await knex('media_consent_events').insert([
    { target_type: 'photo', target_key: 'community-beach', event_type: 'consent', consent_given_by: 'SAMPLE: village chief', consent_recorded_at: '2026-11-20', includes_children: true, guardian_name: 'SAMPLE: parents present', guardian_consent_recorded_at: '2026-11-20', changed_by: admin },
    ...(story ? [{ target_type: 'story', target_key: story.entry_id, event_type: 'consent', consent_given_by: 'SAMPLE: storyteller', consent_recorded_at: '2026-11-21', includes_children: false, changed_by: admin }] : []),
  ]);

  await knex('staff_audit_events').insert([
    { staff_user_id: admin, action: 'crm_csv_export', target_type: 'inquiry', details: JSON.stringify({ row_count: 4, sample: true }) },
    { staff_user_id: editor, action: 'cms_published', target_type: 'cms_entry', target_key: String(post), details: JSON.stringify({ sample: true }) },
  ]);
  await knex('data_changes').insert({ table_name: 'projects', row_key: '1', action: 'update', column_name: 'status', old_value: 'planned', new_value: 'active', staff_user_id: admin });
};
