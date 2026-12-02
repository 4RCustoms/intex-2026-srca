// Ask for the password again before sensitive actions (CSV export, deletes,
// ending someone's sessions) unless it was entered in the last 10 minutes.
// Why: someone who finds a staff laptop left signed in should not be able
// to download every contact or delete records without knowing the password.
const RECENT_MS = 10 * 60 * 1000;

function markConfirmed(session) {
  session.passwordConfirmedAt = Date.now();
}

function isRecent(session) {
  return Boolean(session && session.passwordConfirmedAt && Date.now() - session.passwordConfirmedAt <= RECENT_MS);
}

// Why: Only send people back to our own staff pages after confirming.
function safeNext(value) {
  const next = String(value || '');
  return /^\/admin(?:[/?]|$)/.test(next) && !next.startsWith('//') && !next.includes('\\') ? next : '/admin';
}

function requireRecentPassword(req, res, next) {
  if (isRecent(req.session)) return next();
  // A GET (the export, a delete confirmation page) can simply be opened again
  // afterwards. A POST cannot be replayed, so return to the page it came from.
  let back = req.originalUrl;
  if (req.method !== 'GET') {
    try { back = new URL(req.get('referer') || '', `http://${req.get('host')}`).pathname; } catch { back = '/admin'; }
  }
  res.redirect(`/admin/confirm-password?next=${encodeURIComponent(safeNext(back))}`);
}

module.exports = { RECENT_MS, markConfirmed, isRecent, safeNext, requireRecentPassword };
