// Load the project environment before creating a credential or opening PostgreSQL.
require('dotenv').config(); // Read local secrets from .env without ever committing them.

// Use built-in terminal helpers so staff passwords are hidden during setup.
const readline = require('node:readline/promises'); // Prompt for non-secret account details in the terminal.
const { stdin, stdout } = require('node:process'); // Keep terminal access explicit for password masking.
const db = require('../db/knex'); // Reuse the app's configured PostgreSQL connection.
const passwordPolicy = require('../services/passwordPolicy'); // Refuse common and easy-to-guess passwords.
const { isHoneyAccount } = require('../services/decoys'); // Keep the honey sign-in names unusable for real staff.
const { encryptTotpSecret, generateTotpSecret, hashPassword, provisioningUri } = require('../services/staffAuth'); // Reuse the login's password and MFA formats.

// Read a normal line for account details before enabling raw terminal input.
async function ask(question) { // Keep setup interactive so credentials are not passed on the command line.
  const prompt = readline.createInterface({ input: stdin, output: stdout }); // Use the current terminal for account fields.
  try { // Close the prompt even when input is interrupted.
    return await prompt.question(question); // Return the entered account detail to the provisioning flow.
  } finally { // Avoid leaving a dangling terminal listener.
    prompt.close(); // Release readline before switching the terminal to masked password input.
  } // Finish the prompt lifecycle after collecting one account field.
} // Finish asking for one non-secret account detail.

// Read a secret without echoing its characters into shell history or the screen.
function askHidden(question) { // Require an interactive terminal so secrets are never read from a pipe.
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') throw new Error('Run this command in an interactive terminal to enter passwords safely.'); // Fail closed when input cannot be hidden.
  stdout.write(question); // Show what the user is entering without exposing the value.
  stdin.setRawMode(true); // Disable the terminal's normal input echo while collecting the password.
  stdin.resume(); // Ensure the terminal is sending key data to this process.
  stdin.setEncoding('utf8'); // Read keypresses as text so deletion and Enter are handled predictably.
  return new Promise((resolve, reject) => { // Resolve only after one complete hidden line has been entered.
    let value = ''; // Keep the secret in process memory only for hashing.
    const finish = (error) => { // Restore normal terminal behavior on every exit path.
      stdin.removeListener('data', onData); // Stop collecting the password after completion.
      stdin.setRawMode(false); // Restore visible terminal input for the next command.
      stdout.write('\n'); // Move the next prompt onto a fresh line.
      if (error) reject(error); // Preserve cancellation instead of using a partial password.
      else resolve(value); // Return the complete secret for immediate hashing.
    }; // Finish terminal restoration before defining the key handler.
    const onData = (chunk) => { // Handle the terminal's raw key stream.
      for (const character of chunk) { // Process each key in order if several arrive together.
        if (character === '\u0003') return finish(new Error('Password entry was cancelled.')); // Honor Ctrl+C without persisting partial input.
        if (character === '\r' || character === '\n') return finish(); // End the secret when Enter is pressed.
        if (character === '\u007f' || character === '\b') { // Support backspace on common Windows and Unix terminals.
          value = value.slice(0, -1); // Remove the previous character from the in-memory secret.
          stdout.write('\b \b'); // Erase its mask from the display.
        } else if (character >= ' ') { // Ignore control keys that cannot belong in a password.
          value += character; // Add a printable character to the secret being entered.
          stdout.write('*'); // Show one mask character so the user can see input progress.
        } // Finish processing printable input or backspace for this character.
      } // Finish processing this batch of terminal characters.
    }; // Keep the key handler separate so it can be removed after submission.
    stdin.on('data', onData); // Receive masked password characters until Enter or cancellation.
  }); // Complete the promise after restoring terminal input behavior.
} // Finish reading a masked secret from the interactive terminal.

// Validate and store one MFA-enabled account with the least privilege selected by its creator.
async function main() { // Keep setup as a one-time command outside the public HTTP routes.
  const rawEmail = await ask('Staff email: '); // Ask for the unique sign-in name.
  const email = rawEmail.trim().toLowerCase(); // Normalize email so case cannot create duplicate identities.
  const fullName = (await ask('Full name: ')).trim(); // Ask for the name shown in staff screens.
  const role = (await ask('Role (admin/editor/viewer): ')).trim().toLowerCase(); // Require the creator to choose explicit permissions.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new Error('Enter a valid staff email address.'); // Reject empty or malformed sign-in names.
  if (isHoneyAccount(email)) throw new Error('That email is reserved as a honey account (services/decoys.js). Choose another.'); // Why: A real account here would turn the trap off.
  if (!fullName || fullName.length > 120) throw new Error('Enter a name between 1 and 120 characters.'); // Keep the name within the database column limit.
  if (!['admin', 'editor', 'viewer'].includes(role)) throw new Error('Role must be admin, editor, or viewer.'); // Prevent unsupported role values.
  const password = await askHidden('Password (12+ characters): '); // Keep the password out of command history and terminal output.
  const confirmation = await askHidden('Re-enter password: '); // Catch typing mistakes before the account is stored.
  if (password !== confirmation) throw new Error('The two passwords do not match.'); // Catch typing mistakes before the account is stored.
  const weakness = passwordPolicy.check(password, { email, fullName }); // Why: Refuse common and easy-to-guess passwords, checked on this computer only.
  if (weakness) throw new Error(`Password not accepted: ${weakness}`);
  const existing = await db('staff_users').where({ email }).first(); // Check for an existing account before generating a new factor.
  if (existing) throw new Error('A staff account with that email already exists.'); // Avoid unexpectedly replacing another staff member's access.
  const secret = generateTotpSecret(); // Generate a unique authenticator secret for this account.
  await db('staff_users').insert({ // Create the enabled account only after all fields have passed validation.
    email, // Store the normalized sign-in address.
    full_name: fullName, // Store the display name supplied by the staff administrator.
    password_hash: await hashPassword(password), // Persist only the one-way scrypt result.
    role, // Store the least-privilege role selected by the account creator.
    totp_secret_ciphertext: encryptTotpSecret(secret), // Encrypt the authenticator secret with MFA_ENCRYPTION_KEY.
    totp_enabled: true, // Require both password and authenticator code from the first sign-in.
  }); // Finish storing the new MFA-enabled account before showing setup details.
  stdout.write(`Account created for ${email}.\n`); // Confirm creation without printing password or database values.
  stdout.write(`Authenticator setup URI (keep private): ${provisioningUri(email, secret)}\n`); // Let staff add the factor manually in an authenticator app.
  stdout.write('Save the authenticator in a private place; the URI will not be shown again.\n'); // Warn that anyone with the URI can generate login codes.
} // Finish provisioning one staff account.

// Report setup errors without exposing password hashes, keys or connection strings.
main() // Run account setup only when the repository owner explicitly invokes this script.
  .catch((error) => { // Convert validation or database errors into a short terminal message.
    console.error(error.message); // Do not print error objects that may contain connection details.
    process.exitCode = 1; // Signal failure without abruptly skipping cleanup handlers.
  }) // End the safe terminal error handler for account setup.
  .finally(() => db.destroy()); // Close the PostgreSQL pool after account creation finishes.
