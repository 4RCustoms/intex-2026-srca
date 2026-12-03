// The application form on the university project board
// (/university-projects/apply?problem=<slug>). A team applies for one open
// problem. Saved in one transaction: the application (university_applications),
// and an inquiry of type University with its contact, so the team is in the CRM
// and staff can reply from Inquiries as before. Staff score the application
// in /admin/university.
//
// Protections are the contact form's: 5 submissions per 15 minutes per
// address, a hidden field bots fill in, a time trap, server-side checks. A
// form posted from another website is refused by its Origin header.
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../../db/knex');
const email = require('../../services/email');
const canary = require('../../services/canary');
const inquiryForm = require('../../services/inquiryForm');
const uni = require('../../services/university');

const router = express.Router();
const THANKS = '/university-projects/apply/thanks';
// Why 5 seconds: the contact form's time trap (routes/public/index.js). A person
// needs longer than that to fill in the required fields; a script does not.
const MIN_FILL_MS = 5000;

// Only an open problem takes applications, so a closed one cannot be applied
// for by typing its address. The slug comes from the visitor, so it is cut to
// 80 characters before it reaches the query.
const openProblem = (slug) => (typeof slug === 'string' && slug
  ? db('university_problems as u').join('pillars as pl', 'pl.pillar_id', 'u.pillar_id').where({ 'u.slug': slug.slice(0, 80), 'u.status': 'open' }).select('u.*', 'pl.name as pillar_name').first()
  : null);

// Draws the form. Refused answers come back as 422 with a message per field,
// and the team keeps what they typed.
function renderForm(res, problem, values, errors = {}) {
  res.status(Object.keys(errors).length ? 422 : 200).render('public/university-apply', {
    crumbs: [{ name: 'Get involved', path: '/get-involved' }, { name: 'University projects', path: '/university-projects' }, { name: 'Apply', path: '/university-projects/apply' }],
    title: 'Apply for a student project | Solomon Rise & Care Association',
    description: 'Apply as a student team for an open problem on the SR&C university project board.',
    // One form per problem; the board itself is the page search engines should list.
    noindex: true,
    problem, values, errors,
  });
}

// The form page. It opens only for a problem that is still open.
router.get('/university-projects/apply', async (req, res) => {
  const problem = await openProblem(req.query.problem);
  // No problem chosen, or it is no longer open: back to the board to pick one.
  if (!problem) return res.redirect('/university-projects#problems-heading');
  return renderForm(res, problem, {});
});

// Why: The contact form's limit, counted per address, so the form cannot be
// used to flood the inbox or the database.
const applyLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).render('public/message', {
      title: 'Too many applications',
      description: 'Please wait before sending another application.',
      noindex: true,
      heading: 'Please wait a few minutes',
      body: 'We received several applications from you in a short time. Try again in 15 minutes.',
    }),
});

// Saves an application. The cheap checks run first, so a bot is turned away before any database work.
router.post('/university-projects/apply', applyLimit, async (req, res) => {
  // Browsers send Origin with a form post. One from another site is not our form.
  const origin = req.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* not an address: refused below */ }
    if (host !== req.get('host')) {
      return res.status(403).render('public/message', { title: 'Application not accepted', description: 'This form could not be checked.', noindex: true, heading: 'Application not accepted', body: 'This form came from another site. Open the project board and apply from there.' });
    }
  }
  // Hidden field and missing timestamp: the same quiet answer as the contact
  // form, so a bot learns nothing, and nothing is saved.
  if (req.body.website) return res.redirect(THANKS);
  const openedAt = Number(req.body.opened_at);
  if (!Number.isFinite(openedAt)) return res.redirect(THANKS);

  const problem = await openProblem(req.body.problem);
  if (!problem) return res.redirect('/university-projects#problems-heading');

  // Why: The browser's own checks can be skipped, so every answer is checked
  // again here (services/university.js) before anything is saved.
  const { values, errors } = uni.validateApplication(req.body);
  // Too fast is not always a script (autofill, a pasted proposal), so the form
  // comes back with everything kept instead of being dropped.
  if (Date.now() - openedAt < MIN_FILL_MS) errors.send = 'Your application was not sent yet. Check your answers, then press Send Application again.';
  if (Object.keys(errors).length) return renderForm(res, problem, { ...values, opened_at: openedAt }, errors);

  // Why: Nobody real writes from the canary contact's address (services/canary.js),
  // so seeing it here means the contact list was copied.
  await canary.recordIfCanary(values.contact_email, 'contact');

  // What staff read in Inquiries. The full answers are on the University board.
  // Cut to 4000 characters, the same limit the contact form puts on a message.
  const message = `Application for: ${problem.title}\nTeam: ${values.team_name} (${values.university})\n\nTeam members:\n${values.members}\n\nProposal:\n${values.proposal}`.slice(0, 4000);

  // Why one transaction: an application without its inquiry would be on the
  // board but missing from the CRM, and the reverse. Both save or neither does.
  const saved = await db.transaction(async (trx) => {
    // As on the contact form: a known email is matched, never changed.
    let contact = await trx('contacts').where({ email: values.contact_email }).first();
    if (!contact) {
      // Why newsletter_opt_in is false: applying is consent to be contacted about
      // the application, not to the newsletter.
      [contact] = await trx('contacts').insert({ email: values.contact_email, full_name: values.contact_name, organization: values.university, country: inquiryForm.DEFAULT_COUNTRY, newsletter_opt_in: false }).returning('contact_id');
    }
    // consent_to_contact is true because validateApplication refused the form
    // unless the consent box was ticked.
    const [inquiry] = await trx('inquiries').insert({
      contact_id: contact.contact_id,
      inquiry_type: 'university',
      university_program: values.university,
      message,
      consent_to_contact: true,
      source_page: '/university-projects/apply',
    }).returning('inquiry_id');
    await trx('inquiry_pillars').insert({ inquiry_id: inquiry.inquiry_id, pillar_id: problem.pillar_id });
    await trx('inquiry_support_types').insert({ inquiry_id: inquiry.inquiry_id, support_type: 'student_projects' });
    const [application] = await trx('university_applications').insert({
      problem_id: problem.problem_id,
      team_name: values.team_name,
      university: values.university,
      contact_name: values.contact_name,
      contact_email: values.contact_email,
      members: values.members,
      proposal: values.proposal,
      inquiry_id: inquiry.inquiry_id,
    }).returning('application_id');
    return { inquiry_id: inquiry.inquiry_id, application_id: application.application_id };
  });

  // The same two messages the contact form sends (auto-reply and staff
  // notice). Saved first; a failed or switched-off email never stops the
  // thank-you page, and the page does not say an email was sent.
  await email.sendInquiryEmails({ inquiry_id: saved.inquiry_id, full_name: values.contact_name, email: values.contact_email, message }, inquiryForm.INQUIRY_TYPES.university);

  // Redirect after saving so a page refresh cannot send the form twice.
  return res.redirect(THANKS);
});

// Its own address, so the page after sending is safe to refresh. It shows
// nothing from the application.
router.get('/university-projects/apply/thanks', (req, res) => {
  res.render('public/message', {
    title: 'Application received | Solomon Rise & Care Association',
    description: 'Your application was received.',
    noindex: true,
    heading: 'Thank you. We have your application.',
    body: 'SR&C staff will review it and reply by email.',
    photo: 'bay-mountains',
  });
});

module.exports = router;
