// The public website's built-in pages: home, our work, businesses, the impact map,
// accountability, the university board and the contact form, plus the address the
// chat box posts to and the files search engines read (robots.txt, sitemap.xml).
// Mounted at / by app.js, after the staff routes and before the pages made in the editor.
// Figures from field work come from services/results.js, which counts approved entries only.
// Why most handlers have no try/catch: Express 5 sends an error thrown in an async
// handler to the error page by itself.
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../../db/knex');
const results = require('../../services/results');
const accountability = require('../../services/accountability');
const form = require('../../services/inquiryForm');
const email = require('../../services/email');
const map = require('../../services/map');
const sources = require('../../services/sources');
const decoys = require('../../services/decoys'); // Why: robots.txt lists the robots trap path.
const canary = require('../../services/canary'); // Why: Notice the canary contact's address on the contact form.
const mediaConsent = require('../../services/mediaConsent'); // Why: Keep photos hidden unless staff recorded current permission.
const cms = require('../../services/cms/public');
const publicChatbot = require('../../services/publicChatbot');
const giving = require('../../services/giving');

const router = express.Router();

// When the public page templates and styles last changed, read once at start-up
// from the deployed files' dates (used for the sitemap's lastmod).
const TEMPLATES_CHANGED = (() => {
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..', '..');
  let newest = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else newest = Math.max(newest, fs.statSync(full).mtimeMs);
    }
  };
  try {
    ['views/public', 'views/partials'].forEach((d) => walk(path.join(root, d)));
    walk(path.join(root, 'public/css'));
  } catch (error) {
    // Fails soft: if the files cannot be read, the sitemap goes without this date.
    return null;
  }
  // Never later than today, in case a file carries a future date.
  return newest ? new Date(Math.min(newest, Date.now())) : null;
})();

// The pillars in the order staff set (sort_order). Most pages below list them.
const getPillars = () => db('pillars').orderBy('sort_order');

// Which headline figures each pillar page shows. Jobs and businesses mean
// nothing on the Education page, so each pillar shows only its own results.
// Keys are fields of results.headline(); a fixed value is used as is.
const pillarFigures = {
  education: [
    { label: 'Students enrolled', key: 'studentsEnrolled' },
    // The currency goes in the label because the counting animation in
    // site.js reads the number from the figure's text.
    { label: 'Tuition paid (US dollars)', key: 'tuitionPaidUsd' },
  ],
  'basic-needs': [{ label: 'People served', key: 'peopleServed' }],
  // SRCA's two businesses are pilots with no monthly reports yet, so this page
  // shows SRCA's own program figures (November 2026) instead of report totals.
  'job-creation': [
    { label: 'Local employees', value: 110 },
    { label: 'Business pilots planned', value: 2 },
  ],
};

// Why: Apply the current consent decision to every public photo partial.
router.use(async (req, res, next) => { // Why: Resolve visibility before any public page renders an image.
  try { // Why: A database failure must not accidentally expose unverified media.
    res.locals.activePhotoKeys = await mediaConsent.visibleCatalogKeys(); // Supplied photos show unless staff withdrew them.
    next(); // Why: Continue after the visibility set is ready.
  } catch (error) { // Why: Keep unavailable consent data on the application's normal error path.
    next(error); // Why: Fail closed rather than rendering photos without consent state.
  } // Why: Finish loading public photo permissions.
}); // Why: Protect photo rendering on every route in this public router.

// Online giving (Give page, Stripe Checkout and webhook). Switched off until
// the server has Stripe keys and an admin turns it on at /admin/giving.
router.use(require('./give'));

// Why: Publish only approved field stories with current consent and no sample data.
router.get('/stories', async (req, res) => { // Why: Give approved stories a public route that honors withdrawals.
  const [rows, activeStoryKeys] = await Promise.all([ // Why: Load candidate content and permission state together.
    db('field_entries as e').join('projects as p', 'p.project_id', 'e.project_id').where({ 'e.entry_type': 'story', 'e.review_status': 'approved', 'p.is_sample': false }).select('e.entry_id', 'e.note', 'e.entry_date', 'p.name as project_name').orderBy('e.entry_date', 'desc'), // Why: Exclude unreviewed and labeled sample stories.
    mediaConsent.activeKeys('story'), // Why: Require a current consent event for each story.
  ]); // Why: Finish both independent lookups before rendering.
  const stories = rows.filter((story) => activeStoryKeys.has(String(story.entry_id))); // Why: Hide stories with no current permission or a later withdrawal.
  res.render('public/stories', { crumbs: [{ name: 'Stories', path: '/stories' }], title: 'Stories | Solomon Rise & Care Association', description: 'Stories shared by SR&C with current consent.', stories }); // Why: Render only approved stories with current permission.
}); // Why: Finish registering the public story page.

// ---------- Pages ----------

router.get('/', async (req, res) => {
  // Home shows SRCA's fixed program totals, so it needs only the pillars.
  const pillars = await getPillars();
  res.render('public/home', {
    film: require('../../services/film'), // story film hosted in S3
    pageJs: 'more', // folds long parts away on phones (public/js/more.js)
    title: 'Solomon Rise & Care Association | Solomon Islands nonprofit',
    description:
      'Solomon Rise & Care Association (SR&C) is a charitable association in the Solomon Islands working on education, clean water and shelter, and job creation.',
    pillars,
  });
});

// The public assistant only uses public site facts and approved headline
// results; its separate limiter protects the free provider quota.
const publicChatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Please wait a little before asking another question.' },
});

// Why: The limit above is per address, so a botnet using many addresses could
// still use up SRCA's whole Gemini quota (or bill) in a day. This one counts
// every visitor together. It is per app instance, so with two instances the
// real daily ceiling is twice this.
const PUBLIC_CHAT_DAILY_LIMIT = 300;
const publicChatDailyCap = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: PUBLIC_CHAT_DAILY_LIMIT,
  keyGenerator: () => 'all-visitors',
  standardHeaders: false,
  legacyHeaders: false,
  message: { error: 'The chat assistant has answered all the questions it can today. Please explore the site or contact SR&C.' },
});

// The chat box (public/js/chatbot.js) posts here. Both limits run before the body is read, and the body is capped at 8 kb so a huge request is refused early.
router.post('/api/public-chat', publicChatLimiter, publicChatDailyCap, express.json({ limit: '8kb' }), async (req, res) => {
  // The API key stays on the server; the homepage can still render if setup
  // is unfinished, but the endpoint never pretends an offline reply is AI.
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ error: 'The chat assistant is not set up yet. You can still explore the site or contact SR&C.' });
  }

  // Bound each request before forwarding it so a public visitor cannot use
  // this endpoint to send an unbounded prompt to the free model.
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 600) {
    return res.status(400).json({ error: 'Please enter a question of 1 to 600 characters.' });
  }

  // Reject obvious contact details before they leave SRCA's server; the
  // nearby notice also asks visitors not to enter personal information.
  const history = publicChatbot.validateHistory(req.body?.history);
  if (!history.valid) {
    return res.status(400).json({ error: 'Please start a new question without personal contact details.' });
  }
  if (publicChatbot.containsContactDetails(question)) {
    return res.status(400).json({ error: 'Please remove email addresses or phone numbers before asking.' });
  }

  try {
    // Only the visitor's current question, short in-memory conversation, and
    // public context are sent to Google's Gemini Developer API.
    const answer = await publicChatbot.answer({ question, history: history.messages });
    res.json({ answer, supportPath: publicChatbot.supportPathFor(question) });
  } catch (error) {
    // Log only the provider status, never the visitor's question or API key.
    console.error('Public chatbot provider request failed:', error.statusCode || 'network error');
    res.status(502).json({ error: 'The chat assistant is unavailable right now. Please try again later.' });
  }
});

// Why: Broken JSON or an oversized request failed in express.json() and fell
// through to the site's 500 error page (found by tools/chatbot-stress-test.js).
// Answer the chat box with a short message and the right status instead.
router.use('/api/public-chat', (error, req, res, next) => {
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'That message is too long. Please ask a shorter question.' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'That question could not be read. Please try again.' });
  return next(error);
});

// Our mission. The words are in the template, so the route only sets the title and description.
router.get('/about', (req, res) => {
  res.render('public/about', {
    crumbs: [{ name: 'Our mission', path: '/about' }],
    title: 'Our mission | Solomon Rise & Care Association',
    description: 'Who SR&C is, how it started in 2025, who leads it, its legal status and its partners.',
  });
});

// Lists the pillars from the database, so a renamed pillar shows here with no change to the code.
router.get('/our-work', async (req, res) => {
  res.render('public/work', {
    crumbs: [{ name: 'Our work', path: '/our-work' }],
    title: 'Our work | Solomon Rise & Care Association',
    description: 'The three areas SR&C works in: education, basic human needs, and job creation.',
    pillars: await getPillars(),
  });
});

// One pillar's page. The slug is looked up in the database, so an unknown one gets the normal 404 page.
router.get('/our-work/:slug', async (req, res, next) => {
  const pillar = await db('pillars').where({ slug: req.params.slug }).first();
  if (!pillar) return next(); // falls through to the 404 page
  const [projects, headline, stories] = await Promise.all([
    db('projects').where({ pillar_id: pillar.pillar_id }).orderBy('start_date'),
    results.headline(pillar.pillar_id),
    results.stories(),
  ]);
  res.render('public/pillar', {
    crumbs: [{ name: 'Our work', path: '/our-work' }, { name: pillar.name, path: `/our-work/${pillar.slug}` }],
    title: `${pillar.name} | Solomon Rise & Care Association`,
    description: pillar.summary,
    pillar,
    projects,
    asOf: headline.asOf,
    // Link to the stories page only when this pillar has a story to read there.
    hasStories: stories.some((st) => st.pillar_slug === pillar.slug),
    figures: (pillarFigures[pillar.slug] || []).map((f) => ({ label: f.label, value: f.value ?? headline[f.key] })),
    rateNote:
      pillar.slug === 'education'
        ? `Tuition is paid in Solomon Islands dollars and shown here at ${results.SBD_PER_USD} to 1 US dollar.`
        : null,
    sources: sources[pillar.slug] || [],
  });
});

// The business list. Its figures are each business's latest approved monthly report (services/results.js).
router.get('/businesses', async (req, res) => {
  res.render('public/businesses', {
    crumbs: [{ name: 'Our businesses', path: '/businesses' }],
    title: 'Our businesses | Solomon Rise & Care Association',
    description: 'The small businesses SR&C runs to create jobs, with people employed and start dates.',
    businesses: await results.businesses(),
  });
});

// The three made-up businesses removed in migration 20261203_03. Search
// engines and old link previews still point at them, so send those visitors
// to the real list instead of a "Page not found".
const RETIRED_BUSINESSES = ['honiara-bakery', 'auki-sewing-workshop', 'gizo-boat-repair'];

// One business's profile. It is found in the same list as the page above, so the two pages show the same figures.
router.get('/businesses/:slug', async (req, res, next) => {
  // Why 301: the move is for good, so search engines drop the old address.
  if (RETIRED_BUSINESSES.includes(req.params.slug)) return res.redirect(301, '/businesses');
  const business = (await results.businesses()).find((b) => b.slug === req.params.slug);
  if (!business) return next();
  // More figures for the profile (Brook, 2 Dec 2026), all from records that
  // already exist: the last six approved monthly reports, how many reports and
  // field stories have been approved, and open student problems tied to it.
  const approved = { project_id: business.project_id, review_status: 'approved' };
  const [pillar, reports, reportCount, storyCount, problemCount] = await Promise.all([
    db('pillars').where({ pillar_id: business.pillar_id }).first('name', 'slug'),
    db('field_entries').where({ ...approved, entry_type: 'business_metrics' })
      // Newest month first, the same order services/results.js picks the latest by.
      .orderByRaw("COALESCE(business_month, date_trunc('month', entry_date)::date) DESC, entry_date DESC, created_at DESC").limit(6)
      .select('entry_date', 'employees', 'monthly_revenue', 'monthly_costs'),
    db('field_entries').where({ ...approved, entry_type: 'business_metrics' }).count({ n: '*' }).first(),
    db('field_entries').where({ ...approved, entry_type: 'story' }).count({ n: '*' }).first(),
    db('university_problems').where({ project_id: business.project_id, status: 'open' }).count({ n: '*' }).first(),
  ]);
  res.render('public/business', {
    pillar,
    reports: reports.reverse(), // oldest first, so the bars read left to right
    counts: { reports: Number(reportCount.n), stories: Number(storyCount.n), problems: Number(problemCount.n) },
    crumbs: [{ name: 'Our businesses', path: '/businesses' }, { name: business.name, path: `/businesses/${business.slug}` }],
    title: `${business.name} | Solomon Rise & Care Association`,
    description: business.description,
    business,
  });
});

// The impact map. Each place's latitude and longitude become a point on the built-in island drawing (services/map.js).
router.get('/impact-map', async (req, res) => {
  const places = (await results.mapPlaces()).map((place) => ({ ...place, point: map.toPoint(place.latitude, place.longitude) }));
  res.render('public/impact-map', {
    crumbs: [{ name: 'Impact map', path: '/impact-map' }],
    title: 'Impact map | Solomon Rise & Care Association',
    description: 'Where SR&C projects and businesses are in the Solomon Islands, with results from approved field reports.',
    places,
    mapSize: { width: map.WIDTH, height: map.HEIGHT },
    // With a key the page swaps in a Google map. Without one, or if Google
    // rejects the key, the built-in island drawing stays, so the page never
    // breaks after hand-over.
    mapsKey: process.env.GOOGLE_MAPS_API_KEY || '',
  });
});

// The dashboard filters are plain GET parameters, so a filtered view works
// without scripts and can be bookmarked or shared.
router.get('/accountability', async (req, res) => {
  const [pillars, years] = await Promise.all([getPillars(), accountability.years()]);
  const filters = accountability.readFilters(req.query, years, pillars);
  res.render('public/accountability', {
    crumbs: [{ name: 'Accountability', path: '/accountability' }],
    title: 'Accountability | Solomon Rise & Care Association',
    description: 'Where donations to SR&C go and what they achieve, from live figures, with annual reports and governance documents.',
    pillars, // the last step of the money graphic, and the area filter
    years,
    filters,
    stats: await accountability.dashboard(filters, pillars),
    pageCss: 'accountability',
  });
});

// The university project board. A closed problem leaves the board; an open one, or one with a team chosen, stays. Newest first.
router.get('/university-projects', async (req, res) => {
  const problems = await db('university_problems as u')
    .join('pillars as pl', 'pl.pillar_id', 'u.pillar_id')
    .leftJoin('projects as p', 'p.project_id', 'u.project_id')
    .whereNot('u.status', 'closed')
    .select('u.*', 'pl.name as pillar_name', 'pl.slug as pillar_slug', 'p.name as project_name')
    .orderBy('u.posted_on', 'desc');
  res.render('public/university-projects', {
    crumbs: [{ name: 'Get involved', path: '/get-involved' }, { name: 'University projects', path: '/university-projects' }],
    title: 'University project board | Solomon Rise & Care Association',
    description: 'Open problems from SR&C field work that university student teams can apply to solve.',
    problems,
  });
});
// The application form for one problem on the board.
router.use(require('./university'));

// Linked from the pillar pages and listed in the sitemap; not in the menu or
// footer.
router.get('/success-stories', async (req, res) => {
  const [pillars, stories] = await Promise.all([getPillars(), results.stories()]);
  res.render('public/success-stories', {
    crumbs: [{ name: 'Our work', path: '/our-work' }, { name: 'Success stories', path: '/success-stories' }],
    title: 'Success stories | Solomon Rise & Care Association',
    description: 'Short stories from SR&C field staff about people in education, clean water and jobs.',
    pillars: pillars.map((pillar) => ({ ...pillar, stories: stories.filter((st) => st.pillar_slug === pillar.slug) })),
  });
});

router.get('/get-involved', async (req, res) => {
  res.render('public/get-involved', {
    // Why: The Give Online button shows only while online giving is on. With
    // no Stripe key this reads no table; any failure counts as off.
    givingOpen: (await giving.mode().catch(() => 'off')) !== 'off',
    crumbs: [{ name: 'Get involved', path: '/get-involved' }],
    title: 'Get involved | Solomon Rise & Care Association',
    description: 'How donors, universities and businesses can work with SR&C.',
  });
});

// The privacy notice. The contact and application forms link to it beside their consent tick.
router.get('/privacy', (req, res) => {
  res.render('public/privacy', {
    crumbs: [{ name: 'Privacy', path: '/privacy' }],
    title: 'Privacy | Solomon Rise & Care Association',
    description: 'What information SR&C collects through this site and how it is used.',
  });
});

// ---------- Inquiry form ----------

// Draws the contact form. With errors it answers 422 and gives back what the visitor typed, so nothing has to be entered twice.
async function renderContact(res, values, errors = {}) {
  res.status(Object.keys(errors).length ? 422 : 200).render('public/contact', {
    crumbs: [{ name: 'Contact', path: '/contact' }],
    title: 'Contact | Solomon Rise & Care Association',
    description: 'Send SR&C an inquiry about giving, partnering or volunteering.',
    pillars: await getPillars(),
    form,
    values,
    errors,
  });
}

router.get('/contact', async (req, res) => {
  // Get involved links here with ?type=donor (or university, business) so the
  // visitor does not have to answer the same question twice.
  const type = req.query.type in form.INQUIRY_TYPES ? req.query.type : '';
  const values = { inquiry_type: type, pillars: [], support_types: [] };
  // The project board links here with ?problem=<slug>. Filling in the problem
  // and its area means the team only has to tell us about themselves.
  if (type === 'university' && typeof req.query.problem === 'string') {
    const problem = await db('university_problems').where({ slug: req.query.problem, status: 'open' }).first();
    if (problem) {
      // Shown above the form so the team can see which problem they chose.
      values.problem_title = problem.title;
      values.pillars = [problem.pillar_id];
      values.support_types = ['student_projects'];
      values.message = `Our team would like to apply for: ${problem.title}\n\nWho is on the team:\n\nWhy our team is a good fit:\n`;
    }
  }
  // Record which page sent the visitor, using the path only (never the query
  // string, which could hold personal data).
  let source = '/contact';
  try {
    const referer = new URL(req.get('referer'));
    if (referer.host === req.get('host')) source = referer.pathname;
  } catch {
    // No or invalid referer: keep the default.
  }
  // Why: Returned, so a failed database read reaches the error page. Left
  // floating, the failure had nowhere to go and stopped the whole server.
  return renderContact(res, { ...values, source_page: source });
});

// Five submissions per 15 minutes per visitor is plenty for a person and
// stops a script from flooding the CRM.
const inquiryLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).render('public/message', {
      title: 'Too many messages',
      description: 'Please wait before sending another message.',
      noindex: true,
      heading: 'Please wait a few minutes',
      body: 'We received several messages from you in a short time. Try again in 15 minutes.',
    }),
});

// Saves an inquiry. The cheap bot checks run first, so a script is turned away before any database work.
router.post('/contact', inquiryLimit, async (req, res) => {
  // Honeypot: people never see this field, spam bots fill it in. Pretend it
  // worked so the bot learns nothing, and save nothing.
  if (req.body.website) return res.redirect('/contact/thanks');

  // Time trap: the form carries the moment it was shown. A person needs
  // longer than MIN_FILL_MS to fill in the required fields; a script posts
  // at once. A missing or invalid timestamp counts as a script too. The same
  // quiet response as the honeypot, so the bot learns nothing.
  const MIN_FILL_MS = 5000;
  const openedAt = Number(req.body.opened_at);
  if (!Number.isFinite(openedAt)) return res.redirect('/contact/thanks');

  const pillarIds = (await getPillars()).map((p) => p.pillar_id);
  const { values, errors } = form.validate(req.body, pillarIds);
  // Too fast is not always a script: a person can paste a message or use
  // autofill. Before, this showed "Thank you" and saved nothing, so a real
  // inquiry was lost without anyone knowing. Now the form comes back with
  // everything kept, and pressing Send again a moment later works.
  if (Date.now() - openedAt < MIN_FILL_MS) {
    errors.send = 'Your message was not sent yet. Check your answers, then press Send Message again.';
  }
  if (Object.keys(errors).length) {
    // Send the original time back with the form (see the time trap above).
    return renderContact(res, { ...values, opened_at: openedAt }, errors);
  }

  // Why: Nobody real writes from the canary contact's address (services/canary.js),
  // so this means the contact list was copied. The inquiry is still saved as usual.
  await canary.recordIfCanary(values.email, 'contact');

  // The type is optional on the form but the column and the staff filters
  // need one, so an empty answer is saved as "Something else".
  const inquiryType = values.inquiry_type || form.DEFAULT_INQUIRY_TYPE;

  // One transaction: an inquiry is never saved without its contact or its
  // multi-select answers.
  const inquiryId = await db.transaction(async (trx) => {
    const contactFields = {
      full_name: values.full_name,
      phone: values.phone || null,
      organization: values.organization || null,
      // Optional on the form, required by the column: see DEFAULT_COUNTRY.
      country: values.country || form.DEFAULT_COUNTRY,
      state_region: values.state_region || null,
      newsletter_opt_in: values.newsletter_opt_in,
    };
    // A repeat submitter is matched by email, not duplicated. Why: anyone can
    // type someone else's email, so an existing contact is never changed from
    // the public form. Details that differ are kept on the inquiry for staff.
    let contact = await trx('contacts').where({ email: values.email }).first();
    let submittedDetails = null;
    if (contact) {
      // Most questions are optional now, so an empty answer says nothing about
      // the saved contact. Only answers the visitor gave are compared.
      const changed = Object.keys(contactFields).filter((key) => values[key] && contactFields[key] !== contact[key]);
      if (changed.length) submittedDetails = Object.fromEntries(changed.map((key) => [key, contactFields[key]]));
    } else {
      [contact] = await trx('contacts').insert({ email: values.email, ...contactFields }).returning('contact_id');
    }

    const [inquiry] = await trx('inquiries')
      .insert({
        contact_id: contact.contact_id,
        inquiry_type: inquiryType,
        giving_range: values.giving_range || null,
        university_program: values.university_program || null,
        message: values.message,
        consent_to_contact: values.consent_to_contact,
        source_page: values.source_page,
        submitted_details: submittedDetails,
      })
      .returning('inquiry_id');

    // Both questions are optional, and knex refuses an insert of no rows.
    if (values.pillars.length) await trx('inquiry_pillars').insert(values.pillars.map((pillar_id) => ({ inquiry_id: inquiry.inquiry_id, pillar_id })));
    if (values.support_types.length) {
      await trx('inquiry_support_types').insert(
        values.support_types.map((support_type) => ({ inquiry_id: inquiry.inquiry_id, support_type }))
      );
    }
    return inquiry.inquiry_id;
  });

  // Saved first; a failed email is logged inside sendInquiryEmails and never
  // stops the visitor seeing the thank-you page.
  await email.sendInquiryEmails({ inquiry_id: inquiryId, ...values }, form.INQUIRY_TYPES[inquiryType]);

  // Redirect after saving so a page refresh cannot send the form twice.
  res.redirect('/contact/thanks');
});

// Its own address, so the page after sending is safe to refresh. It shows nothing the visitor typed.
router.get('/contact/thanks', (req, res) => {
  res.render('public/message', {
    title: 'Message received | Solomon Rise & Care Association',
    description: 'Your message was received.',
    noindex: true,
    heading: 'Thank you. We have your message.',
    body: 'A member of SR&C staff will reply by email within five working days.',
    photo: 'bay-mountains', // Brook chose this photo for the thank-you page (2 Dec 2026).
  });
});

// ---------- Search engines ----------

// security.txt (RFC 9116): tells security researchers where to report a
// problem they find. Why: without it, a well-meaning person who finds a hole
// has no obvious place to say so. Expires must be renewed before that date.
router.get('/.well-known/security.txt', (req, res) => {
  res.type('text/plain').send([
    `Contact: mailto:${res.locals.org.email}`,
    'Expires: 2027-12-01T00:00:00.000Z',
    'Preferred-Languages: en',
    `Canonical: ${res.locals.siteUrl}/.well-known/security.txt`,
    '',
  ].join('\n'));
});

// The trap path is listed as off limits and linked from nowhere, so only a robot hunting for hidden areas visits it (services/decoys.js).
router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(
    // Staff areas are kept out of search. Everything public stays open to all
    // crawlers, including AI search tools, so SRCA can be found there too.
    ['User-agent: *', 'Disallow: /admin', 'Disallow: /field', 'Disallow: /login', 'Disallow: /contact/thanks', `Disallow: ${decoys.ROBOTS_TRAP_PATH}`, '', `Sitemap: ${res.locals.siteUrl}/sitemap.xml`].join('\n')
  );
});

// Built from the database so a new pillar or business is listed without
// anyone editing a file.
router.get('/sitemap.xml', async (req, res) => {
  const [pillars, businesses, cmsEntries] = await Promise.all([
    getPillars(),
    db('projects').where({ kind: 'business' }).select('slug'),
    cms.sitemapEntries(),
  ]);
  const paths = [
    '/',
    '/about',
    '/our-work',
    ...pillars.map((p) => `/our-work/${p.slug}`),
    '/businesses',
    ...businesses.map((b) => `/businesses/${b.slug}`),
    '/impact-map',
    '/accountability',
    // The page that holds the field staff's stories. /stories is left out:
    // it lists only stories with a consent record, and none are recorded yet,
    // so search engines would list a page with nothing on it.
    '/success-stories',
    '/get-involved',
    '/university-projects',
    '/contact',
    '/privacy',
    // The blog only once a post is published, as in the menus.
    ...(cmsEntries.some((e) => e.type === 'post') ? ['/blog'] : []),
  ];
  // lastmod tells crawlers when to come back. A page changes when its
  // numbers change (a field entry is approved) or when the site's templates
  // or styles change in a deploy, so the later of the two is used. Before,
  // only the approval date counted, and a redesign looked like "no change".
  const latest = await db('field_entries').where('review_status', 'approved').max({ d: 'entry_date' }).first();
  const dates = [latest.d && new Date(latest.d), TEMPLATES_CHANGED].filter(Boolean);
  const lastmod = dates.length ? new Date(Math.max(...dates)).toISOString().slice(0, 10) : null;
  const urls = paths
    .map((p) => `  <url><loc>${res.locals.siteUrl}${p}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`)
    // Pages and posts from the editor: published and not hidden from search.
    // Their own edit date is the lastmod. Slugs are only a-z, 0-9 and hyphens, so they need no escaping.
    .concat(cmsEntries.map((e) => `  <url><loc>${res.locals.siteUrl}${e.type === 'post' ? '/blog' : ''}/${e.slug}</loc><lastmod>${new Date(e.updated_at).toISOString().slice(0, 10)}</lastmod></url>`))
    .join('\n');
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
  );
});

module.exports = router;
