// The inquiry form's choices and server-side checks live in one place so the
// form, the validation and (later) the CRM filters can never disagree.

const INQUIRY_TYPES = {
  donor: 'Individual donor',
  funder: 'Foundation or institutional funder',
  university: 'University',
  business: 'Business',
  volunteer: 'Volunteer or mentor',
  other: 'Something else',
};

const SUPPORT_TYPES = {
  funding: 'Funding',
  student_projects: 'Student projects',
  mentoring: 'Mentoring',
  expertise: 'Expertise',
  in_kind: 'In-kind goods or services',
};

const GIVING_RANGES = ['Under $1,000', '$1,000 to $9,999', '$10,000 to $49,999', '$50,000 or more', 'Not sure yet'];

const COUNTRIES = ['United States', 'Solomon Islands', 'Australia', 'New Zealand', 'Canada', 'United Kingdom', 'Other'];

// What is saved when the visitor leaves an optional question empty. Both
// database columns must hold a value, and both are choices the form and the
// staff screens already know.
const DEFAULT_INQUIRY_TYPE = 'other';
const DEFAULT_COUNTRY = 'Other';

// Checkboxes arrive as a string when one is ticked and an array when several
// are. Always work with an array.
const asArray = (value) => (value === undefined ? [] : [].concat(value));
const clean = (value, max) => String(value || '').trim().slice(0, max);

// Returns { values, errors }. `errors` is keyed by field name so the form can
// show each message next to its field.
function validate(body, pillarIds) {
  const values = {
    inquiry_type: clean(body.inquiry_type, 20),
    full_name: clean(body.full_name, 120),
    email: clean(body.email, 254).toLowerCase(),
    phone: clean(body.phone, 40),
    organization: clean(body.organization, 160),
    country: clean(body.country, 60),
    state_region: clean(body.state_region, 60),
    pillars: asArray(body.pillars).map(Number).filter((id) => pillarIds.includes(id)),
    support_types: asArray(body.support_types).filter((s) => s in SUPPORT_TYPES),
    giving_range: clean(body.giving_range, 40),
    university_program: clean(body.university_program, 160),
    message: clean(body.message, 4000),
    newsletter_opt_in: body.newsletter_opt_in === 'on',
    consent_to_contact: body.consent_to_contact === 'on',
    source_page: clean(body.source_page, 200) || '/contact',
  };

  // Kept short so a visitor is not turned away: a name, an email, a message,
  // consent, and one area and one kind of support (the staff inquiry screen
  // cannot save an inquiry without those two). Every other question is
  // optional. Type and country are checked only when an answer was sent: a
  // value that is not on the list did not come from the form.
  // The checks run in the order the questions appear, so the list of
  // problems at the top of the form reads top to bottom.
  const errors = {};
  if (!values.full_name) errors.full_name = 'Enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'Enter an email address like name@example.com.';
  if (!values.message) errors.message = 'Write a short message.';
  if (values.inquiry_type && !Object.hasOwn(INQUIRY_TYPES, values.inquiry_type)) errors.inquiry_type = 'Choose what best describes you from the list.';
  if (!values.pillars.length) errors.pillars = 'Choose at least one area of work.';
  if (!values.support_types.length) errors.support_types = 'Choose at least one kind of support.';
  if (values.country && !COUNTRIES.includes(values.country)) errors.country = 'Choose your country from the list.';
  if (!values.consent_to_contact) errors.consent_to_contact = 'We need your consent before we can reply.';

  // Only keep answers that apply to this kind of inquiry, so we store no
  // more than SRCA needs.
  if (!['donor', 'funder'].includes(values.inquiry_type) || !GIVING_RANGES.includes(values.giving_range)) values.giving_range = '';
  if (values.inquiry_type !== 'university') values.university_program = '';

  return { values, errors };
}

module.exports = { INQUIRY_TYPES, SUPPORT_TYPES, GIVING_RANGES, COUNTRIES, DEFAULT_INQUIRY_TYPE, DEFAULT_COUNTRY, validate };
