// Canary contact: one CRM contact whose email address no real person uses
// and SR&C never writes to. Someone who copies the contact list (a database
// dump, a stolen backup) and then tries that address on this site, to sign
// in as staff or to send the contact form, shows up on the admin Security
// page, next to the decoy hits.
//
// Why: The address lives only in the server setting CANARY_CONTACT_EMAIL,
// never in a database column or label. Someone who copies the database sees
// an ordinary contact and has no way to tell it apart from the others.
// Left empty, the canary is off and nothing else changes.
const decoys = require('./decoys');

const CANARY_CONTACT_EMAIL = (process.env.CANARY_CONTACT_EMAIL || '').trim().toLowerCase();

// Why: Fixed text shown on the Security page in place of a URL, never the typed email.
const EVENTS = {
  login: '/login (canary contact email)',
  contact: '/contact (canary contact email)',
};

function isCanaryContact(email) {
  return Boolean(CANARY_CONTACT_EMAIL) && String(email || '').trim().toLowerCase() === CANARY_CONTACT_EMAIL;
}

// Records the use and returns. Why: The request then carries on exactly as for
// any other address, so whoever is using the list cannot tell it was noticed.
// A save failure must not change what they see either.
async function recordIfCanary(email, where) {
  if (!isCanaryContact(email)) return;
  await decoys.record(EVENTS[where], 'POST').catch(() => console.error('Canary event could not be saved'));
}

module.exports = { CANARY_CONTACT_EMAIL, EVENTS, isCanaryContact, recordIfCanary };
