// CSRF protection for staff actions. Another website could otherwise make a
// signed-in staff member's browser post to /admin (for example, archive an
// inquiry) without them knowing. Every staff form now carries a random token
// that only our own pages know, and the server refuses a post without it.
const { randomBytes, timingSafeEqual } = require('node:crypto');

// Why: Only staff areas change data for a signed-in user. /login has no
// session yet, and the public contact form is protected by its own checks.
function isStaffPath(path) {
  return path === '/logout' || path === '/admin' || path.startsWith('/admin/');
}

function matches(expected, submitted) {
  if (typeof submitted !== 'string' || submitted.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(submitted), Buffer.from(expected));
}

// A file upload arrives as multipart/form-data, which is not read until the
// upload handler runs, so the token is not visible here yet. Those routes are
// listed below and must call csrf.verify(req) themselves right after reading
// the form.
const CHECKED_BY_ROUTE = new Set(['/admin/media/upload']);

function verify(req) {
  const submitted = (req.body && req.body._csrf) || req.get('X-CSRF-Token');
  return Boolean(req.session && req.session.csrfToken) && matches(req.session.csrfToken, submitted);
}

function csrf(req, res, next) {
  // Why: Visitors without a staff session get no token and no session cookie.
  if (!req.session || !req.session.staffUserId) return next();
  // Why: One token per sign-in. Login replaces the session, so a new token follows.
  if (!req.session.csrfToken) req.session.csrfToken = randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !isStaffPath(req.path)) return next();
  if (CHECKED_BY_ROUTE.has(req.path) && req.is('multipart/form-data')) return next();
  // Why: Forms send the token as a hidden field; the Data Tables script sends it as a header.
  const submitted = (req.body && req.body._csrf) || req.get('X-CSRF-Token');
  if (matches(req.session.csrfToken, submitted)) return next();
  res.status(403).render('public/message', {
    title: 'Action not accepted',
    description: 'This action could not be checked.',
    noindex: true,
    heading: 'Action not accepted',
    body: 'This form was out of date or came from another site. Go back, reload the page and try again.',
  });
}

module.exports = csrf;
module.exports.verify = verify;
