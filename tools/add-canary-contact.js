// Adds the canary contact to the CRM (see services/canary.js). Run once on the
// server after CANARY_CONTACT_EMAIL is set: node tools/add-canary-contact.js
// Safe to run again: if the contact is already there, it changes nothing.
require('dotenv').config();
const { ask } = require('./terminal');
const db = require('../db/knex');
const { CANARY_CONTACT_EMAIL } = require('../services/canary');

async function main() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(CANARY_CONTACT_EMAIL)) throw new Error('Set CANARY_CONTACT_EMAIL to the canary address first.');
  const existing = await db('contacts').where({ email: CANARY_CONTACT_EMAIL }).first();
  if (existing) {
    console.log(`The canary contact is already there (contact #${existing.contact_id}). Nothing changed.`);
    return;
  }
  // Why: The person running this chooses a name that looks like an ordinary
  // partner, so the row does not stand out in a copied contact list.
  const fullName = (await ask('Name shown on the contact: ')).trim();
  const organization = (await ask('Organization (optional): ')).trim();
  const country = (await ask('Country: ')).trim();
  if (!fullName || fullName.length > 120) throw new Error('Enter a name between 1 and 120 characters.');
  if (organization.length > 160) throw new Error('Keep the organization under 160 characters.');
  if (!country || country.length > 60) throw new Error('Enter a country between 1 and 60 characters.');
  const [row] = await db('contacts')
    .insert({ email: CANARY_CONTACT_EMAIL, full_name: fullName, organization: organization || null, country })
    .returning('contact_id');
  console.log(`Canary contact added (contact #${row.contact_id}). The admin Security page now shows it.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
