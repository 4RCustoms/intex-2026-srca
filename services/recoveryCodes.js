// One-time recovery codes for staff who lose their authenticator. A code is
// typed into the "Authenticator code" box at sign-in, together with the
// password, so signing in still needs two things.
const { createHash, randomInt } = require('node:crypto');
const db = require('../db/knex');

const COUNT = 8;
// Why: No 0/O or 1/I/L, so codes copied from paper are not misread. 10
// characters from 32 letters is about 50 bits: far too many to guess.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const normalize = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const hash = (code) => createHash('sha256').update(normalize(code)).digest('hex');

// Why: The login box also takes six-digit authenticator codes; only a
// value shaped like a recovery code is checked against this table.
function looksLike(code) {
  return /^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$/.test(String(code || '').trim());
}

// Replaces any old codes with new ones and returns them once, for the
// person to save. Only their hashes are stored.
async function issue(staffUserId) {
  const codes = Array.from({ length: COUNT }, () => {
    const raw = Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  await db.transaction(async (trx) => {
    await trx('staff_recovery_codes').where({ staff_user_id: staffUserId }).del();
    await trx('staff_recovery_codes').insert(codes.map((c) => ({ staff_user_id: staffUserId, code_hash: hash(c) })));
  });
  return codes;
}

// Uses a code if it is valid and unused. Why: one UPDATE that only matches an
// unused code, so the same code can never sign in twice, even at once.
async function consume(staffUserId, code) {
  const used = await db('staff_recovery_codes')
    .where({ staff_user_id: staffUserId, code_hash: hash(code) })
    .whereNull('used_at')
    .update({ used_at: db.fn.now() });
  return used === 1;
}

async function remaining(staffUserId) {
  const row = await db('staff_recovery_codes').where({ staff_user_id: staffUserId }).whereNull('used_at').count({ n: '*' }).first();
  return Number(row.n);
}

module.exports = { COUNT, looksLike, issue, consume, remaining };
