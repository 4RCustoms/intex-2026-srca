// Staff sessions end after IDLE_MS without activity, and always MAX_MS after
// sign-in. Why: a staff laptop left open, or a shared phone in the field,
// should not stay signed in to the CRM all day.
const IDLE_MS = 30 * 60 * 1000;
const MAX_MS = 8 * 60 * 60 * 1000;
// Why: Saving "last active" on every click would write to the session table
// on every request; once a minute is precise enough for a 30-minute limit.
const TOUCH_MS = 60 * 1000;

function start(session) {
  session.signedInAt = Date.now();
  session.lastSeenAt = Date.now();
}

function middleware(req, res, next) {
  const s = req.session;
  if (!s || !s.staffUserId) return next();
  const now = Date.now();
  // Why: Sessions from before this change have no times; start counting now.
  if (!s.signedInAt) s.signedInAt = now;
  if (!s.lastSeenAt) s.lastSeenAt = now;
  if (now - s.lastSeenAt <= IDLE_MS && now - s.signedInAt <= MAX_MS) {
    if (now - s.lastSeenAt > TOUCH_MS) s.lastSeenAt = now;
    return next();
  }
  // Why: regenerate, not destroy: the old session row is deleted, and the rest of
  // the request carries on with an empty session, like any visitor's.
  s.regenerate((error) => {
    if (error) return next(error);
    // Why: Staff pages explain why they have to sign in again; public pages carry on as a visitor.
    if (req.path === '/admin' || req.path.startsWith('/admin/') || req.path === '/logout') return res.redirect('/login?timeout=1');
    next();
  });
}

module.exports = { IDLE_MS, MAX_MS, start, middleware };
