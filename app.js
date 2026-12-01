require('dotenv').config();
const path = require('path');
const express = require('express');
const org = require('./services/org');
const seo = require('./services/seo');
const { photos, forPillar } = require('./services/photos');
const programs = require('./services/programs');

const app = express();
const SITE_URL = (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Behind the Beanstalk load balancer the visitor's address arrives in a
// header. Trusting one proxy hop makes rate limiting count real visitors.
app.set('trust proxy', 1);
app.disable('x-powered-by');

// In production static files are cached for a week: on costly mobile data a
// repeat visit should download almost nothing. In development nothing is
// cached, so a style change shows on the next refresh.
const staticMaxAge = process.env.NODE_ENV === 'production' ? '7d' : 0;
app.use(express.static(path.join(__dirname, 'public'), { maxAge: staticMaxAge }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

// One address for the site. The load balancer, the default Beanstalk URL and
// "www." all reach this app; Google should only ever see SITE_URL, or it
// splits the site's ranking across copies. Only active when CANONICAL_HOST
// is set (production), so localhost keeps working.
const CANONICAL_HOST = process.env.CANONICAL_HOST;
app.use((req, res, next) => {
  // The load balancer's health check must get a 200 from any host name.
  if (!CANONICAL_HOST || req.path === '/health' || req.hostname === CANONICAL_HOST) return next();
  res.redirect(301, `https://${CANONICAL_HOST}${req.originalUrl}`);
});

app.get('/health', (req, res) => res.type('text/plain').send('ok'));

// Added to CSS and JS links (?v=...). Browsers cache those files for a week,
// so each deploy needs a new address or visitors keep the old styles. The
// server's start time changes on every deploy.
const ASSET_VERSION = Date.now().toString(36);

// Values every template needs.
app.use((req, res, next) => {
  res.locals.assetVersion = ASSET_VERSION;
  res.locals.org = org;
  res.locals.seo = seo;
  res.locals.photos = photos;
  res.locals.pillarPhotos = forPillar;
  res.locals.programs = programs;
  res.locals.googleVerification = process.env.GOOGLE_SITE_VERIFICATION;
  res.locals.bingVerification = process.env.BING_SITE_VERIFICATION;
  res.locals.siteUrl = SITE_URL;
  res.locals.currentPath = req.path;
  res.locals.canonical = SITE_URL + (req.path === '/' ? '/' : req.path.replace(/\/$/, ''));
  res.locals.formatDate = (d) =>
    new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  res.locals.formatNumber = (n) => Number(n || 0).toLocaleString('en-US');
  next();
});

app.use('/', require('./routes/public'));

app.use((req, res) => {
  res.status(404).render('public/message', {
    title: 'Page not found',
    description: 'This page does not exist.',
    noindex: true,
    heading: 'Page not found',
    body: 'The page may have moved. Start again from the home page.',
  });
});

// Last-resort handler: log the real error for staff, show visitors a plain
// message with no technical detail.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('public/message', {
    title: 'Something went wrong',
    description: 'The page could not be loaded.',
    noindex: true,
    heading: 'Something went wrong',
    body: 'The page could not be loaded. Please try again in a few minutes.',
  });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`SRCA site running on port ${port}`));
