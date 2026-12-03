// Account lockout. After MAX_FAILURES failed sign-ins within WINDOW_MINUTES,
// the account is locked for LOCK_MINUTES and its owner is emailed. The
// per-address limit in routes/admin/index.js still applies on top of this.
const db = require('../db/knex');
const email = require('./email');

const MAX_FAILURES = 10;
const WINDOW_MINUTES = 15;
const LOCK_MINUTES = 15;

function isLocked(staffUser) {
  return Boolean(staffUser && staffUser.locked_until && new Date(staffUser.locked_until) > new Date());
}

// Why: One UPDATE does the counting, so two failures arriving at the same
// moment cannot both read the old count and lose one.
async function recordFailure(staffUser) {
  const [row] = await db('staff_users')
    .where({ staff_user_id: staffUser.staff_user_id })
    .update({
      failed_login_count: db.raw(`CASE WHEN failed_login_started_at IS NULL OR failed_login_started_at < now() - interval '${WINDOW_MINUTES} minutes' THEN 1 ELSE failed_login_count + 1 END`),
      failed_login_started_at: db.raw(`CASE WHEN failed_login_started_at IS NULL OR failed_login_started_at < now() - interval '${WINDOW_MINUTES} minutes' THEN now() ELSE failed_login_started_at END`),
    })
    .returning(['failed_login_count']);
  if (!row || row.failed_login_count < MAX_FAILURES) return false;
  await db('staff_users').where({ staff_user_id: staffUser.staff_user_id }).update({
    locked_until: db.raw(`now() + interval '${LOCK_MINUTES} minutes'`),
    failed_login_count: 0,
    failed_login_started_at: null,
  });
  // Why: The owner learns someone is guessing their password, even if it was
  // not them. A failed email must not stop the lock.
  await email.deliver({
    to: staffUser.email,
    subject: 'Your SR&C staff sign-in is locked for 15 minutes',
    text:
      `Hello ${staffUser.full_name},\n\n` +
      `There were ${MAX_FAILURES} failed sign-ins to your SR&C staff account in ${WINDOW_MINUTES} minutes, so it is locked for ${LOCK_MINUTES} minutes.\n\n` +
      'If this was you, wait and try again. If it was not you, tell an SR&C admin, because someone may be guessing your password.\n\n' +
      'Solomon Rise & Care Association',
    kind: 'lockout',
  }).catch(() => console.error('Lockout email could not be sent'));
  return true;
}

async function recordSuccess(staffUser) {
  if (!staffUser.failed_login_count && !staffUser.locked_until && !staffUser.failed_login_started_at) return;
  await db('staff_users').where({ staff_user_id: staffUser.staff_user_id }).update({ failed_login_count: 0, failed_login_started_at: null, locked_until: null });
}

module.exports = { MAX_FAILURES, WINDOW_MINUTES, LOCK_MINUTES, isLocked, recordFailure, recordSuccess };
