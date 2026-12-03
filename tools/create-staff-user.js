// Load the project environment before creating a credential or opening PostgreSQL.
require('dotenv').config(); // Read local secrets from .env without ever committing them.

// Use built-in terminal helpers so staff passwords are hidden during setup.
const { stdout } = require('node:process'); // Print the one-time setup details.
const { ask, askHidden } = require('./terminal'); // Hidden password entry, shared with reset-staff-access.js.
const db = require('../db/knex'); // Reuse the app's configured PostgreSQL connection.
const recoveryCodes = require('../services/recoveryCodes'); // Issue one-time codes for a lost authenticator.
const passwordPolicy = require('../services/passwordPolicy'); // Refuse common and easy-to-guess passwords.
const { isHoneyAccount } = require('../services/decoys'); // Keep the honey sign-in names unusable for real staff.
const { encryptTotpSecret, generateTotpSecret, hashPassword, provisioningUri } = require('../services/staffAuth'); // Reuse the login's password and MFA formats.

// Validate and store one MFA-enabled account with the least privilege selected by its creator.
async function main() { // Keep setup as a one-time command outside the public HTTP routes.
  const rawEmail = await ask('Staff email: '); // Ask for the unique sign-in name.
  const email = rawEmail.trim().toLowerCase(); // Normalize email so case cannot create duplicate identities.
  const fullName = (await ask('Full name: ')).trim(); // Ask for the name shown in staff screens.
  const role = (await ask('Role (admin/editor/viewer/employee): ')).trim().toLowerCase(); // Require the creator to choose explicit permissions.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new Error('Enter a valid staff email address.'); // Reject empty or malformed sign-in names.
  if (isHoneyAccount(email)) throw new Error('That email is reserved as a honey account (services/decoys.js). Choose another.'); // Why: A real account here would turn the trap off.
  if (!fullName || fullName.length > 120) throw new Error('Enter a name between 1 and 120 characters.'); // Keep the name within the database column limit.
  if (!['admin', 'editor', 'viewer', 'employee'].includes(role)) throw new Error('Role must be admin, editor, viewer, or employee.'); // Prevent unsupported role values.
  const password = await askHidden('Password (12+ characters): '); // Keep the password out of command history and terminal output.
  const confirmation = await askHidden('Re-enter password: '); // Catch typing mistakes before the account is stored.
  if (password !== confirmation) throw new Error('The two passwords do not match.'); // Catch typing mistakes before the account is stored.
  const weakness = passwordPolicy.check(password, { email, fullName }); // Why: Refuse common and easy-to-guess passwords, checked on this computer only.
  if (weakness) throw new Error(`Password not accepted: ${weakness}`);
  const existing = await db('staff_users').where({ email }).first(); // Check for an existing account before generating a new factor.
  if (existing) throw new Error('A staff account with that email already exists.'); // Avoid unexpectedly replacing another staff member's access.
  // Why: A field employee signs in to the field app with email and password only, so
  // there is no authenticator to set up and no recovery codes to print.
  if (role === 'employee') {
    await db('staff_users').insert({ email, full_name: fullName, password_hash: await hashPassword(password), role, totp_enabled: false, password_changed_at: db.fn.now() });
    stdout.write(`Field account created for ${email}. They sign in at /field/ with this email and password.\n`);
    return;
  }
  const secret = generateTotpSecret(); // Generate a unique authenticator secret for this account.
  const [created] = await db('staff_users').insert({ // Create the enabled account only after all fields have passed validation.
    email, // Store the normalized sign-in address.
    full_name: fullName, // Store the display name supplied by the staff administrator.
    password_hash: await hashPassword(password), // Persist only the one-way scrypt result.
    role, // Store the least-privilege role selected by the account creator.
    totp_secret_ciphertext: encryptTotpSecret(secret), // Encrypt the authenticator secret with MFA_ENCRYPTION_KEY.
    totp_enabled: true, // Require both password and authenticator code from the first sign-in.
  }).returning('staff_user_id'); // Finish storing the new MFA-enabled account before showing setup details.
  const codes = await recoveryCodes.issue(created.staff_user_id); // Why: A way back in if the authenticator phone is lost.
  stdout.write(`Account created for ${email}.\n`); // Confirm creation without printing password or database values.
  stdout.write(`Authenticator setup URI (keep private): ${provisioningUri(email, secret)}\n`); // Let staff add the factor manually in an authenticator app.
  stdout.write('Save the authenticator in a private place; the URI will not be shown again.\n'); // Warn that anyone with the URI can generate login codes.
  stdout.write(`Recovery codes (each works once, in place of an authenticator code; keep them on paper, apart from the phone):\n  ${codes.join('\n  ')}\n`); // Why: Shown once; only their hashes are stored.
} // Finish provisioning one staff account.

// Report setup errors without exposing password hashes, keys or connection strings.
main() // Run account setup only when the repository owner explicitly invokes this script.
  .catch((error) => { // Convert validation or database errors into a short terminal message.
    console.error(error.message); // Do not print error objects that may contain connection details.
    process.exitCode = 1; // Signal failure without abruptly skipping cleanup handlers.
  }) // End the safe terminal error handler for account setup.
  .finally(() => db.destroy()); // Close the PostgreSQL pool after account creation finishes.
