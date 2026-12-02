// Canary contact: one CRM contact whose email address no real person uses.
// SR&C never writes to it, so any mail that arrives there means someone
// copied the contact list (a database dump, a stolen backup) and is using it.
//
// Why: The address lives only in the server setting CANARY_CONTACT_EMAIL,
// never in a database column or label. Someone who copies the database sees
// an ordinary contact and has no way to tell it apart from the others.
// Left empty, the canary is off and nothing else changes.
const CANARY_CONTACT_EMAIL = (process.env.CANARY_CONTACT_EMAIL || '').trim().toLowerCase();

function isCanaryContact(email) {
  return Boolean(CANARY_CONTACT_EMAIL) && String(email || '').trim().toLowerCase() === CANARY_CONTACT_EMAIL;
}

module.exports = { CANARY_CONTACT_EMAIL, isCanaryContact };
