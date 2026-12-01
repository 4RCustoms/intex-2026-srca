// Decoy URLs: addresses SRCA's site never uses, but that automated scanners
// try on every website looking for WordPress, database tools or leaked
// config files. No person following our links can reach them, so a request
// to one is a sign that something is probing the site.
//
// Approach follows the "application HTTP decoy" route of
// github.com/christianjohnston-ai/honeypot (reviewed 1 Dec 2026): exact
// fixed paths, a normal 404 in reply, and an event that stores no cookies,
// headers, request body, query string or IP address.
const db = require('../db/knex');

// Why: Exact paths only. Matching patterns would risk catching a real page.
const DECOY_PATHS = new Set([
  '/wp-login.php',
  '/wp-admin',
  '/xmlrpc.php',
  '/.env',
  '/.git/config',
  '/phpmyadmin',
  '/administrator',
  '/admin.php',
  '/config.php',
  '/server-status',
]);

// Why: Scanners often add a trailing slash (/wp-admin/); count it as the same decoy.
function decoyFor(path) {
  const trimmed = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return DECOY_PATHS.has(trimmed) ? trimmed : null;
}

// Why: Only the matched decoy (from our own list) and a short method name are
// saved, so nothing a visitor typed is stored or later shown to staff.
async function record(decoyPath, method) {
  const httpMethod = /^[A-Z]{1,10}$/.test(method) ? method : 'OTHER';
  await db('security_decoy_events').insert({ decoy_path: decoyPath, http_method: httpMethod });
}

module.exports = { DECOY_PATHS, decoyFor, record };
