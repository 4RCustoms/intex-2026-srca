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
  // Why: Scanners look for backups and database dumps left in the web root.
  '/backup.zip',
  '/db.sql',
  '/.env.bak',
]);

// Robots trap: listed as "Disallow" in robots.txt and linked from nowhere.
// Search engines obey robots.txt and never visit it; bots that read
// robots.txt to find hidden areas go straight there.
const ROBOTS_TRAP_PATH = '/staff-archive';
DECOY_PATHS.add(ROBOTS_TRAP_PATH);

// Honey staff accounts: sign-in names that look like an admin but belong to
// no one. Password-guessing tools try exactly these, so any sign-in attempt
// with one is a probe. tools/create-staff-user.js refuses to create them.
const HONEY_ACCOUNTS = new Set(['admin@solomonrise.org', 'administrator@solomonrise.org']);
// Why: Shown on the Security page in place of a URL. Fixed text, never the typed email.
const HONEY_ACCOUNT_EVENT = '/login (honey staff account)';

// Why: Shown on the Security page when the hidden field on /login was filled in.
const LOGIN_TRAP_EVENT = '/login (hidden field filled)';

function isHoneyAccount(email) {
  return HONEY_ACCOUNTS.has(String(email || '').trim().toLowerCase());
}

// Honey cookie: the sign-in page sets "srca_role=viewer". Nothing reads it
// for access; real roles live only in the server-side session. Someone who
// edits it (to "admin", say) is trying to raise their access by hand.
// Why: Only on /login, because the privacy page says public pages set no cookies.
const HONEY_COOKIE = { name: 'srca_role', value: 'viewer', event: '(honey cookie changed)' };

function honeyCookieChanged(cookieHeader) {
  if (!cookieHeader) return false;
  const match = String(cookieHeader).match(/(?:^|;\s*)srca_role=([^;]*)/);
  return Boolean(match) && match[1] !== HONEY_COOKIE.value;
}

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

module.exports = { DECOY_PATHS, ROBOTS_TRAP_PATH, decoyFor, record, HONEY_ACCOUNTS, HONEY_ACCOUNT_EVENT, isHoneyAccount, LOGIN_TRAP_EVENT, HONEY_COOKIE, honeyCookieChanged };
