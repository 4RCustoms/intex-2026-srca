// Use Node's cryptography so password and MFA secrets do not need another dependency.
const { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, timingSafeEqual } = require('node:crypto'); // Keep cryptographic primitives inside the maintained Node runtime.
const { promisify } = require('node:util'); // Wrap scrypt's callback API so authentication can await it safely.

// Map each role to its minimum access level so route checks stay consistent.
const ROLE_LEVEL = { viewer: 1, editor: 2, admin: 3 }; // Higher levels include the read access granted to lower roles.
const SCRYPT_N = 16384; // Use a memory-hard work factor that fits the project's Node 20 baseline.
const SCRYPT_R = 8; // Keep scrypt's block-size setting explicit in stored hashes.
const SCRYPT_P = 1; // Keep parallelism low to limit the cost of concurrent login attempts.
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // RFC 4648 alphabet used by authenticator apps.
const scryptAsync = promisify(scrypt); // Keep password derivation asynchronous to avoid blocking page requests.

// Read the key only when MFA encryption is needed so public pages can boot without auth secrets.
function encryptionKey() { // Fail closed if staff MFA encryption is not configured.
  const encoded = process.env.MFA_ENCRYPTION_KEY || ''; // Never supply a development fallback for a production secret.
  const key = Buffer.from(encoded, 'base64'); // Store the 32-byte AES key as base64 in environment configuration.
  if (key.length !== 32) throw new Error('MFA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.'); // Reject weak or malformed encryption keys.
  return key; // Reuse the validated key for encrypting and decrypting TOTP secrets.
} // Finish reading the configured MFA encryption key.

// Encode raw authenticator bytes without pulling in a Base32 package.
function encodeBase32(bytes) { // Keep account provisioning compatible with standard authenticator apps.
  let bits = 0; // Track the number of bits waiting to be emitted.
  let value = 0; // Hold a small window of input bits while encoding.
  let output = ''; // Build the human-readable Base32 secret.
  for (const byte of bytes) { // Read each random secret byte once.
    value = (value << 8) | byte; // Append the next eight bits to the working window.
    bits += 8; // Record the size of the working window.
    while (bits >= 5) { // Emit each complete Base32 group.
      output += BASE32[(value >>> (bits - 5)) & 31]; // Map five bits to one RFC 4648 symbol.
      bits -= 5; // Remove the group that was just emitted.
    } // Finish emitting the next Base32 group when enough bits are buffered.
  } // Finish encoding each source byte.
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31]; // Pad only the final symbol, as authenticator apps expect.
  return output; // Return an unpadded secret that is easy to enter manually.
} // Finish the Base32 encoder.

// Decode an authenticator's Base32 secret into the bytes required by HMAC.
function decodeBase32(secret) { // Reject characters outside the standard alphabet instead of guessing.
  const normalized = String(secret).toUpperCase().replace(/=+$/u, '').replace(/\s+/gu, ''); // Accept common grouped and padded display forms.
  let bits = 0; // Track the number of buffered bits.
  let value = 0; // Hold decoded symbols until a full byte is available.
  const output = []; // Collect secret bytes without exposing them in logs.
  for (const character of normalized) { // Convert each Base32 symbol in order.
    const index = BASE32.indexOf(character); // Find the symbol's five-bit value.
    if (index < 0) throw new Error('The authenticator secret is not valid Base32.'); // Stop malformed secrets before HMAC verification.
    value = (value << 5) | index; // Append the symbol's five bits to the working window.
    bits += 5; // Record the size of the working window.
    if (bits >= 8) { // Emit every full byte.
      output.push((value >>> (bits - 8)) & 255); // Convert the next eight bits into one secret byte.
      bits -= 8; // Remove the byte that was just emitted.
    } // Finish emitting a decoded byte when enough bits are buffered.
  } // Finish decoding each supplied symbol.
  return Buffer.from(output); // Return raw key material only to the verification code.
} // Finish the Base32 decoder.

// Hash a password with a fresh random salt so identical passwords do not share hashes.
async function hashPassword(password) { // Store the algorithm parameters beside the hash for future migration.
  const salt = randomBytes(16); // Give every password an independent salt.
  const derived = await scryptAsync(password, salt, 64, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 }); // Spend CPU and memory per attempt to slow guessing.
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${derived.toString('base64url')}`; // Persist only the salt and derived value.
} // Finish deriving one salted password hash.

// Compare a submitted password with the stored scrypt value in constant time.
async function verifyPassword(password, encoded) { // Fail closed for malformed or unsupported stored hashes.
  const [algorithm, n, r, p, saltText, hashText] = String(encoded || '').split('$'); // Parse only the fields written by hashPassword.
  if (algorithm !== 'scrypt' || Number(n) !== SCRYPT_N || Number(r) !== SCRYPT_R || Number(p) !== SCRYPT_P || !saltText || !hashText) return false; // Avoid attacker-controlled scrypt cost parameters.
  const expected = Buffer.from(hashText, 'base64url'); // Decode the expected 64-byte derived value.
  if (expected.length !== 64) return false; // Reject truncated or tampered database values.
  const actual = await scryptAsync(password, Buffer.from(saltText, 'base64url'), expected.length, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 }); // Derive the candidate using trusted parameters.
  return timingSafeEqual(actual, expected); // Avoid leaking password-match timing through byte comparison.
} // Finish comparing one candidate password.

// Encrypt the reversible TOTP secret with AES-GCM because verification needs the original key.
function encryptTotpSecret(secret) { // Protect MFA factors if a database copy is exposed.
  const iv = randomBytes(12); // Use a unique nonce for each authenticated encryption operation.
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv); // Authenticate both the encrypted secret and its contents.
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]); // Encrypt the Base32 secret bytes.
  return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`; // Store version, nonce, tag and ciphertext together.
} // Finish encrypting one authenticator factor.

// Decrypt only secrets that use the current authenticated encryption format.
function decryptTotpSecret(encoded) { // Reject unknown versions instead of silently weakening protection.
  const [version, ivText, tagText, ciphertextText] = String(encoded || '').split('.'); // Read the versioned database representation.
  if (version !== 'v1' || !ivText || !tagText || !ciphertextText) throw new Error('The stored MFA secret has an unsupported format.'); // Fail closed on incomplete ciphertext.
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivText, 'base64url')); // Recreate the authenticated decryption context.
  decipher.setAuthTag(Buffer.from(tagText, 'base64url')); // Require the GCM authentication tag before returning plaintext.
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, 'base64url')), decipher.final()]).toString('utf8'); // Verify integrity before exposing the secret to TOTP code.
} // Finish decrypting one authenticated ciphertext.

// Generate a random Base32 secret that can be entered in any standard authenticator app.
function generateTotpSecret() { // Keep the factor unique for every provisioned staff account.
  return encodeBase32(randomBytes(20)); // Use 160 bits of cryptographically secure random material.
} // Finish generating one authenticator secret.

// Build an otpauth URI for staff to enter when their account is created.
function provisioningUri(email, secret) { // Use manual entry so no QR image dependency is needed.
  const label = encodeURIComponent(`SRCA:${email}`); // Identify the account clearly in the authenticator app.
  const issuer = encodeURIComponent('SRCA'); // Let the authenticator group SRCA codes by issuer.
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`; // Match the standard six-digit TOTP parameters.
} // Finish building one authenticator enrollment URI.

// Check the current and adjacent 30-second windows to account for small device clock drift.
function matchingTotpCounter(secret, submitted, now = Date.now()) { // Return the matched time step so login can consume each code once.
  if (!/^\d{6}$/u.test(String(submitted || ''))) return false; // Reject malformed values before timing comparison.
  const key = decodeBase32(secret); // Decode the encrypted account secret only after the caller decrypts it.
  const candidate = Buffer.from(String(submitted), 'ascii'); // Use a fixed-width byte buffer for constant-time comparison.
  for (const offset of [-1, 0, 1]) { // Allow one 30-second step on either side of server time.
    const counter = BigInt(Math.floor(now / 30000) + offset); // Convert the time step to the HOTP counter.
    const movingFactor = Buffer.alloc(8); // Encode the counter in the eight-byte format required by HOTP.
    movingFactor.writeBigUInt64BE(counter); // Store the counter in network byte order.
    const digest = createHmac('sha1', key).update(movingFactor).digest(); // Calculate the RFC 4226 HMAC for this time window.
    const index = digest[digest.length - 1] & 15; // Use the low nibble for dynamic truncation.
    const binary = digest.readUInt32BE(index) & 0x7fffffff; // Keep the truncated value non-negative.
    const expected = Buffer.from(String(binary % 1000000).padStart(6, '0'), 'ascii'); // Format the standard six-digit code.
    if (timingSafeEqual(candidate, expected)) return counter.toString(); // Return the matched step for an atomic replay check.
  } // Finish checking the allowed TOTP time windows.
  return null; // Reject codes outside the short clock-drift window.
} // Finish checking one submitted authenticator code.

// Guard routes on the server so hidden links never substitute for role checks.
function requireRole(requiredRole) { // Require the caller to choose the minimum role for each admin action.
  if (!ROLE_LEVEL[requiredRole]) throw new Error(`Unknown staff role: ${requiredRole}`); // Catch route configuration mistakes at startup.
  return (req, res, next) => { // Apply the access check to every matching request.
    const staffUser = req.staffUser; // Read the verified database account loaded by the app middleware.
    if (!staffUser) return res.redirect('/login'); // Require login before evaluating permissions.
    if (!ROLE_LEVEL[staffUser.role] || ROLE_LEVEL[staffUser.role] < ROLE_LEVEL[requiredRole]) return res.status(403).render('public/message', { title: 'Access denied', description: 'This staff account cannot open that page.', noindex: true, heading: 'Access denied', body: 'Ask an administrator if you need access to this page.' }); // Deny unknown roles and avoid exposing role policy details.
    next(); // Continue only after the server has confirmed the user's role.
  }; // Return the permission middleware for the requested role.
} // Finish building one server-side role guard.

// Export only the functions required by login routes and the provisioning command.
module.exports = { decryptTotpSecret, encryptTotpSecret, generateTotpSecret, hashPassword, matchingTotpCounter, provisioningUri, requireRole, verifyPassword }; // Keep authentication logic in one reviewable service.
