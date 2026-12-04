// Security headers sent with every response. Written by hand instead of
// adding a package: each line below is one header the team can explain.

// Why: The only inline script is the one-line "js" class switch in
// views/partials/top.ejs. Allowing it by its hash keeps every other inline
// script blocked. If that line changes, this hash must change too.
const INLINE_JS_HASH = "'sha256-Du+OJKJSbdUgz5nrHeWWINvez6XKDDU/tyj/5c2uvwo='";

// Why: Google Maps is only loaded when its key is set (see public/js/site.js),
// so its addresses are only allowed then.
const MAPS = process.env.GOOGLE_MAPS_API_KEY
  ? { script: ' https://maps.googleapis.com', img: ' https://*.googleapis.com https://*.gstatic.com https://*.google.com', connect: ' https://*.googleapis.com' }
  : { script: '', img: '', connect: '' };

const production = process.env.NODE_ENV === 'production';

// Why: The home page film and its poster are hosted in S3 (services/film.js).
const FILM = require('./film').ORIGIN;
// Why: Uploaded photos and videos are served from the MEDIA_BUCKET bucket
// (services/cms/media.js). Allow it too when it is a different bucket.
const MEDIA = process.env.MEDIA_BUCKET ? `https://${process.env.MEDIA_BUCKET}.s3.${process.env.AWS_REGION || 'us-east-2'}.amazonaws.com` : '';
const EXTRA = MEDIA && MEDIA !== FILM ? ` ${MEDIA}` : '';

// Why: The Give page's form posts to our server, which answers with a
// redirect to Stripe Checkout. Browsers apply form-action to that redirect
// too, so Stripe's address has to be allowed on the page that holds the form.
// Only that one page gets it, and only while online giving is switched on
// (routes/public/give.js). Every other response keeps the policy without it.
const STRIPE_CHECKOUT = 'https://checkout.stripe.com';

// The policy, with any extra addresses a form may be sent on to.
const policy = (formAction = '') => [
  "default-src 'self'",
  `script-src 'self' ${INLINE_JS_HASH}${MAPS.script}`,
  // Why: Several templates set a width or colour with style="" (e.g. the
  // business progress bar), and Google Fonts serves the stylesheet.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  // Why: blob: is used by the share buttons, which build an image in the browser.
  `img-src 'self' data: blob: ${FILM}${EXTRA}${MAPS.img}`,
  `media-src 'self' ${FILM}${EXTRA}`,
  `connect-src 'self'${MAPS.connect}`,
  // Why: The Video block plays a YouTube or Vimeo link in a frame.
  "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com",
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self'${formAction}`,
  // Why: No other site may show our pages in a frame (clickjacking).
  "frame-ancestors 'none'",
  ...(production ? ['upgrade-insecure-requests'] : []),
].join('; ');

const CSP = policy();
const CSP_GIVE_PAGE = policy(` ${STRIPE_CHECKOUT}`);

// app.js runs this on every request before any route, so no response leaves without these headers.
module.exports = function securityHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': CSP,
    // Why: Older browsers ignore frame-ancestors; this header covers them.
    'X-Frame-Options': 'DENY',
    // Why: The browser must use the file type the server states and not guess one, so a file sent as an image is never run as a script.
    'X-Content-Type-Options': 'nosniff',
    // Why: Other sites see only "solomonrise.org", never the page path a visitor came from.
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Why: The field app needs the camera and location on our own pages; nothing else does.
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()',
  });
  // Why: Only over HTTPS. Browsers then refuse plain HTTP to the site for a
  // year, so a network attacker cannot strip the encryption on a later visit.
  if (production) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
};

// Replaces the policy on one response: the Give page while giving is on.
module.exports.allowStripeCheckout = (res) => res.set('Content-Security-Policy', CSP_GIVE_PAGE);
