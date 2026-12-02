// Sign-in events in the staff audit log: failed sign-ins to a real account,
// and successful sign-ins from a browser that account has not used before.
// Never stored: the password, the authenticator code or the IP address.
const { createHash, randomBytes } = require('node:crypto');
const db = require('../db/knex');

const DEVICE_COOKIE = 'srca_device';
const ONE_YEAR = 365 * 24 * 60 * 60 * 1000;

// Why: Enough for an admin to recognise "that's my laptop", without storing
// the full browser string.
function browserLabel(userAgent) {
  const ua = String(userAgent || '');
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other browser';
  const system = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'other system';
  return `${browser} on ${system}`;
}

// reason is one of our own fixed words: password, code, code_reused, locked, inactive.
async function recordFailure(staffUser, reason, req) {
  await db('staff_audit_events').insert({
    staff_user_id: staffUser.staff_user_id,
    action: 'sign_in_failed',
    target_type: 'staff_user',
    target_key: String(staffUser.staff_user_id),
    details: { reason, browser: browserLabel(req.get('user-agent')) },
  });
}

const hash = (id) => createHash('sha256').update(id).digest('hex');

// After a successful sign-in: remember this browser, and log it if it is new.
async function checkDevice(req, res, staffUser) {
  // Why: Only accept an ID in our own format; anything else gets a new random ID.
  let id = (String(req.headers.cookie || '').match(/(?:^|;\s*)srca_device=([0-9a-f]{64})(?:;|$)/) || [])[1];
  if (!id) id = randomBytes(32).toString('hex');
  const known = { staff_user_id: staffUser.staff_user_id, device_hash: hash(id) };
  const seenBefore = await db('staff_known_devices').where(known).update({ last_seen_at: db.fn.now() });
  if (!seenBefore) {
    // Why: onConflict covers two sign-ins from the same new browser at the same moment.
    await db('staff_known_devices').insert(known).onConflict(['staff_user_id', 'device_hash']).ignore();
    await db('staff_audit_events').insert({
      staff_user_id: staffUser.staff_user_id,
      action: 'sign_in_new_device',
      target_type: 'staff_user',
      target_key: String(staffUser.staff_user_id),
      details: { browser: browserLabel(req.get('user-agent')) },
    });
  }
  // Why: httpOnly so page scripts cannot read it; it only identifies the browser to us.
  res.cookie(DEVICE_COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: ONE_YEAR });
}

module.exports = { recordFailure, checkDevice, browserLabel };
