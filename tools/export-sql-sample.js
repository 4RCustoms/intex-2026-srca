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

  // Field app: a visit and a funded activity sent from the phone, with the
  // people, workers, wages and materials that hang off them, a photo, a
  // correction and a (revoked, never-valid) phone session.
  const { randomUUID } = require('node:crypto');
  const visit = randomUUID();
  const funded = randomUUID();
  await knex('field_entries').insert([
    { entry_id: visit, project_id: 4, entry_type: 'visit', record_type: 'visit', entry_date: '2026-11-28', recorded_at: '2026-11-28T09:30:00Z', recorded_by: editor, sent_by: editor, visit_status: 'on_track', note: 'SAMPLE: Checked the two new rain tanks; both full and clean.', place_text: 'SAMPLE: Fiu village, Malaita', review_status: 'approved' },
    { entry_id: funded, project_id: 1, entry_type: 'people_served', record_type: 'served', served_mode: 'named', activity_kind: 'funded', entry_date: '2026-11-29', recorded_at: '2026-11-29T03:00:00Z', recorded_by: editor, sent_by: editor, people_served: 2, amount: 310, note: 'SAMPLE: Paid two helpers and bought supplies for the shave ice shop.', review_status: 'pending', parent_entry_id: visit },
  ]);
  const [p1, p2] = [randomUUID(), randomUUID()];
  await knex('people').insert([
    { person_id: p1, first_name: 'Sample', family_name: 'Person One', age_group: 'adult', consent_given_by: 'SAMPLE: self', consent_given_at: '2026-11-29', created_by: editor },
    { person_id: p2, first_name: 'Sample', family_name: 'Person Two', age_group: 'child', consent_given_by: 'SAMPLE: parent', consent_given_at: '2026-11-29', created_by: editor },
  ]);
  await knex('entry_people').insert([{ entry_id: funded, person_id: p1 }, { entry_id: funded, person_id: p2 }]);
  const worker = randomUUID();
  await knex('workers').insert({ worker_id: worker, full_name: 'Sample Worker', created_by: editor });
  await knex('entry_wages').insert({ wage_id: randomUUID(), entry_id: funded, worker_id: worker, hours: 16, amount: 160 });
  await knex('entry_materials').insert([
    { material_id: randomUUID(), entry_id: funded, item: 'SAMPLE: Shave ice syrup (bottles)', quantity: 6, unit_price: 15 },
    { material_id: randomUUID(), entry_id: funded, item: 'SAMPLE: Paper cups (packs)', quantity: 4, unit_price: 15 },
  ]);
  // A 1x1 grey PNG stands in for a real photo.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==', 'base64');
  await knex('field_photos').insert({ photo_id: randomUUID(), entry_id: visit, bytes: png, width: 1, height: 1, size_bytes: png.length, shows_people: false, uploaded_by: editor, kind: 'photo' });
  await knex('field_entry_corrections').insert({ correction_id: randomUUID(), entry_id: visit, sent_by: editor, fields: JSON.stringify({ visit_status: 'complete' }), status: 'accepted', decided_by: admin, decided_at: knex.fn.now() });
  await knex('field_sessions').insert({ token_hash: '0'.repeat(64), staff_user_id: editor, device_label: 'SAMPLE phone', expires_at: '2026-12-01T00:00:00Z', revoked_at: '2026-11-30T00:00:00Z' });

  // Page editor media library (a file entry only; no image is stored here).
  await knex('cms_media').insert({ storage: 'local', base_key: 'sample/sample-image', original_name: 'sample-image.jpg', width: 1600, height: 900, widths: JSON.stringify([400, 800, 1600]), alt_text: 'SAMPLE: placeholder image', uploaded_by: editor, bytes: 245000 });

  // CRM: emails the site sent, and an AI reply draft saved on an inquiry.
  await knex('email_log').insert([
    { to_address: 'ana.sample@example.org', kind: 'auto_reply', subject: 'SAMPLE: Thank you for contacting SR&C', inquiry_id: inquiries[0], status: 'sent' },
    { to_address: 'sample.admin@example.org', kind: 'staff_notice', subject: 'SAMPLE: New inquiry', inquiry_id: inquiries[2], status: 'not_sent', reason: 'Email is turned off in this sample' },
  ]);
  const [firstNote] = await knex('inquiry_notes').where({ inquiry_id: inquiries[0] }).pluck('inquiry_note_id');
  await knex('inquiry_reply_drafts').insert({ inquiry_id: inquiries[0], body: 'SAMPLE: Hi Ana, thank you for your interest in school fees. Here is our education budget...', kind: 'auto', requested_by_user_id: admin, used_in_note_id: firstNote });

  // Giving: one test-mode online gift and the Give page setting.
  await knex('online_gifts').insert({ stripe_ref: 'sample_ref_0001', frequency: 'once', amount_cents: 5000, currency: 'usd', payment_method: 'card', donor_name: 'Ana Sample', donor_email: 'ana.sample@example.org', contact_id: ana, livemode: false });
  await knex('site_settings').insert({ key: 'giving_mode', value: 'off', updated_by: admin });

  // University Project Board: scores, a milestone and its progress report.
  await knex('university_scores').insert([
    { application_id: 1, reviewer_id: admin, fit_score: 5, feasibility_score: 4, skills_score: 4, cost_score: 3, comment: 'SAMPLE: Strong fit; budget needs detail.' },
    { application_id: 1, reviewer_id: editor, fit_score: 4, feasibility_score: 4, skills_score: 5, cost_score: 4 },
  ]);
  const [milestone] = await knex('university_milestones').insert({ application_id: 1, title: 'SAMPLE: Site survey and design', due_on: '2027-02-15', amount_cents: 150000, status: 'report_received' }).returning('milestone_id').then((rows) => rows.map((r) => r.milestone_id));
  await knex('university_progress_reports').insert({ milestone_id: milestone, summary: 'SAMPLE: Survey finished; draft design attached.', received_by: admin });

  // Security page: a decoy hit and the alert window it fell in.
  await knex('security_decoy_events').insert({ decoy_path: '/wp-admin', http_method: 'GET' });
  await knex('security_alert_windows').insert({ window_start: '2026-11-30T00:00:00Z', hit_count: 1 });
};
