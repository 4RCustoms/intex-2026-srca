// Watches the decoy URLs listed in services/decoys.js. A hit is saved, then
// the request carries on to the site's normal "Page not found", so a scanner
// cannot tell a decoy from any other missing page.
const rateLimit = require('express-rate-limit');
const decoys = require('../../services/decoys');

// Why: A scanner can send thousands of requests. After 30 hits from one
// address in 15 minutes, stop saving more rows so the database cannot be
// flooded. The visitor still gets the same 404, and no rate-limit headers are
// sent, because those would reveal that the URL is special.
const recordLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: false,
  legacyHeaders: false,
  handler: (req, res, next) => next(),
});

module.exports = async function decoyWatch(req, res, next) {
  // Why: The honey cookie (see services/decoys.js) only comes back changed if
  // someone edited it by hand to try to raise their access.
  const decoyPath = decoys.decoyFor(req.path) || (decoys.honeyCookieChanged(req.headers.cookie) ? decoys.HONEY_COOKIE.event : null);
  if (!decoyPath) return next();
  recordLimit(req, res, async () => {
    // Why: The limiter calls this same callback when it is over the limit, so
    // check its count before saving.
    if (req.rateLimit && req.rateLimit.used > req.rateLimit.limit) return next();
    try {
      await decoys.record(decoyPath, req.method);
    } catch (err) {
      // Why: A database problem must never change what the visitor sees.
      // Log a fixed message only; the request details stay out of the logs.
      console.error('Decoy event could not be saved');
    }
    next();
  });
};
