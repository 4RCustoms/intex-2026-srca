// Runs the data retention job once and prints what it deleted:
//   npm run retention
// The app also runs it daily in production (services/retention.js).
require('dotenv').config();
const db = require('../db/knex');
const retention = require('../services/retention');

retention.run()
  .then((n) => console.log(`Deleted ${n.decoyEvents} decoy hits, ${n.sessions} expired sessions, ${n.inquiries} closed inquiries, ${n.contacts} contacts.`))
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => db.destroy());
