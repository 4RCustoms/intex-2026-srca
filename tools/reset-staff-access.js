// Reset a staff member who lost their password or authenticator phone.
// Run in a terminal on a computer with the database credentials:
//   node tools/reset-staff-access.js
// Why a server tool and not a web form: until SRCA has an email service there
// is no safe way to prove who is asking over the web. A person with server
// access checks the request (in person or by phone) and runs this.
require('dotenv').config(); // Read local secrets from .env without ever committing them.

const { stdout } = require('node:process');
const { ask, askHidden } = require('./terminal'); // Hidden password entry, shared with create-staff-user.js.
const db = require('../db/knex');
const passwordPolicy = require('../services/passwordPolicy');
const recoveryCodes = require('../services/recoveryCodes');
const { encryptTotpSecret, generateTotpSecret, hashPassword, provisioningUri } = require('../services/staffAuth');

async function main() {
  const email = (await ask('Staff email to reset: ')).trim().toLowerCase();
  const staffUser = await db('staff_users').where({ email }).first();
  if (!staffUser) throw new Error('No staff account has that email.');
  // Why: "codes" only issues new recovery codes, e.g. for accounts made before codes existed.
  const what = (await ask('Reset what? (password / authenticator / both / codes): ')).trim().toLowerCase();
  if (!['password', 'authenticator', 'both', 'codes'].includes(what)) throw new Error('Answer password, authenticator, both or codes.');

  const changes = {
    // Why: Clear any lock, so the person can sign in straight away with the new details.
    failed_login_count: 0, failed_login_started_at: null, locked_until: null, updated_at: db.fn.now(),
  };
  if (what === 'password' || what === 'both') {
    const password = await askHidden('New password (12+ characters): ');
    if (password !== await askHidden('Re-enter new password: ')) throw new Error('The two passwords do not match.');
    const weakness = passwordPolicy.check(password, { email, fullName: staffUser.full_name });
    if (weakness) throw new Error(`Password not accepted: ${weakness}`);
    changes.password_hash = await hashPassword(password);
  }
  let secret = null;
  if (what === 'authenticator' || what === 'both') {
    secret = generateTotpSecret();
    changes.totp_secret_ciphertext = encryptTotpSecret(secret);
    changes.totp_enabled = true;
    changes.last_totp_counter = null; // Why: The new authenticator starts its own count.
  }

  await db.transaction(async (trx) => {
    await trx('staff_users').where({ staff_user_id: staffUser.staff_user_id }).update(changes);
    // Why: Whoever had the old password or phone must not stay signed in.
    await trx('staff_sessions').whereRaw("(sess->>'staffUserId')::int = ?", [staffUser.staff_user_id]).del();
    // Why: Recorded against the account that was reset; there is no signed-in staff member here.
    await trx('staff_audit_events').insert({ staff_user_id: staffUser.staff_user_id, action: 'access_reset', target_type: 'staff_user', target_key: String(staffUser.staff_user_id), details: { reset: what, by: 'tools/reset-staff-access.js' } });
  });
  // Why: Old recovery codes may be with the lost phone, so always issue new ones.
  const codes = await recoveryCodes.issue(staffUser.staff_user_id);

  stdout.write(`Reset ${what} for ${email}. Their sessions have ended and any lock is cleared.\n`);
  if (secret) stdout.write(`New authenticator setup URI (keep private): ${provisioningUri(email, secret)}\n`);
  stdout.write(`New recovery codes (old ones no longer work):\n  ${codes.join('\n  ')}\n`);
  stdout.write('Give these to the person privately. They are not shown again.\n');
}

main()
  .catch((error) => {
    console.error(error.message); // Never print error objects that may contain connection details.
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
