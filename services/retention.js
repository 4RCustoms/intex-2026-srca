// Deletes data SRCA no longer needs. Why: data that is not kept cannot leak,
// and the privacy page tells people how long we keep what they send.
// The periods are set here, in one place; change them here and on
// views/public/privacy.ejs together.
const db = require('../db/knex');
const { CANARY_CONTACT_EMAIL } = require('./canary');

const RETENTION = {
  decoyEventDays: 90, // Bot probes are only useful for spotting recent patterns.
  closedInquiryYears: 3, // Closed conversations, with their notes and answers.
};
const DAY_MS = 24 * 60 * 60 * 1000;

async function run() {
  const decoyCutoff = new Date(Date.now() - RETENTION.decoyEventDays * DAY_MS);
  const inquiryCutoff = new Date(Date.now() - RETENTION.closedInquiryYears * 365 * DAY_MS);
  return db.transaction(async (trx) => {
    const decoyEvents = await trx('security_decoy_events').where('created_at', '<', decoyCutoff).del();
    // Why: The record of which alert emails went out is kept no longer than the hits themselves.
    await trx('security_alert_windows').where('window_start', '<', decoyCutoff).del();
    // Why: connect-pg-simple already removes expired sessions every 15 minutes; this catches
    // any left over, for example while the app was stopped.
    const sessions = await trx('staff_sessions').where('expire', '<', trx.fn.now()).del();
    // Notes, answers and additional contacts go with each inquiry (ON DELETE CASCADE).
    const inquiries = await trx('inquiries').where({ status: 'closed' }).where('created_at', '<', inquiryCutoff).del();
    // Why: A person with no inquiries left, who did not ask for the newsletter, has
    // nothing SRCA still needs their details for.
    const oldContacts = trx('contacts')
      .where({ newsletter_opt_in: false })
      .whereNotExists(trx('inquiries').whereRaw('inquiries.contact_id = contacts.contact_id').select(trx.raw('1')))
      .where('created_at', '<', inquiryCutoff);
    // Why: The canary contact never has an inquiry on purpose; deleting it would switch the alarm off.
    if (CANARY_CONTACT_EMAIL) oldContacts.whereNot('email', CANARY_CONTACT_EMAIL);
    const contacts = await oldContacts.del();
    return { decoyEvents, sessions, inquiries, contacts };
  });
}

// Why: Run once a day while the app is up. With two Beanstalk instances it may
// run twice a day; the deletes are the same either way.
function schedule() {
  const tick = () => run()
    .then((n) => console.log(`Retention: deleted ${n.decoyEvents} decoy hits, ${n.sessions} expired sessions, ${n.inquiries} closed inquiries, ${n.contacts} contacts`))
    .catch(() => console.error('Retention job failed'));
  setTimeout(tick, 60 * 1000).unref(); // a minute after start, so it never slows a deploy
  setInterval(tick, DAY_MS).unref();
}

module.exports = { RETENTION, run, schedule };
