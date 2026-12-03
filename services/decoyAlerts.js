// Emails admins a short summary when decoy addresses were hit: at most one
// email per 15 minutes. Why: the Security page only helps if someone looks at
// it; an email means a probe is noticed the same day.
const db = require('../db/knex');
const { deliver } = require('./email');
const { isHoneyAccount } = require('./decoys');

const WINDOW_MS = 15 * 60 * 1000;
const CHECK_EVERY_MS = 60 * 1000;

const time = (d) => d.toISOString().slice(11, 16);

// Looks at the last finished 15-minute window. Returns what happened, for tests.
async function run(now = Date.now()) {
  const end = new Date(Math.floor(now / WINDOW_MS) * WINDOW_MS);
  const start = new Date(end.getTime() - WINDOW_MS);
  const hits = await db('security_decoy_events')
    .where('created_at', '>=', start).andWhere('created_at', '<', end)
    .groupBy('decoy_path').select('decoy_path').count('* as n').orderBy('n', 'desc');
  const total = hits.reduce((sum, h) => sum + Number(h.n), 0);
  if (!total) return { sent: 0, total: 0, window: start };

  // Why: Only the server that adds this window's row sends, so two servers
  // never send the same email.
  const claimed = await db('security_alert_windows').insert({ window_start: start, hit_count: total }).onConflict('window_start').ignore().returning('window_start');
  if (!claimed.length) return { sent: 0, total, window: start, alreadySent: true };

  const admins = (await db('staff_users').where({ role: 'admin', is_active: true }).select('email', 'full_name'))
    .filter((a) => !isHoneyAccount(a.email));
  const site = process.env.SITE_URL || 'https://solomonrise.org';
  const subject = `SR&C security: ${total} decoy hit${total === 1 ? '' : 's'} between ${time(start)} and ${time(end)} UTC`;
  const text = [
    `Something tried ${total} address${total === 1 ? '' : 'es'} that no real visitor uses, between ${time(start)} and ${time(end)} UTC on ${start.toISOString().slice(0, 10)}:`,
    '',
    ...hits.map((h) => `- ${h.decoy_path}: ${h.n}`),
    '',
    'This is usually an automated scanner and needs no action. The decoys show it nothing real.',
    `See the details on the Security page: ${site}/admin/security`,
    'If something else looks wrong too, follow docs/INCIDENT_RESPONSE.md in the code repository.',
    '',
    'You get at most one of these emails every 15 minutes.',
  ].join('\n');
  let sent = 0;
  for (const admin of admins) {
    // Why: One failed address must not stop the others getting the alert.
    // deliver() answers sent: false when email is off and the message was only logged.
    try { if ((await deliver({ to: admin.email, subject, text, kind: 'security_alert' })).sent) sent += 1; } catch { console.error('Decoy alert email could not be sent'); }
  }
  return { sent, total, window: start };
}

// Production only, like the retention job, so local testing never emails anyone.
function schedule() {
  setInterval(() => run().catch(() => console.error('Decoy alert check failed')), CHECK_EVERY_MS).unref();
}

module.exports = { WINDOW_MS, run, schedule };
