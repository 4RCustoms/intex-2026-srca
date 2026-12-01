require('dotenv').config();
const path = require('path');
const express = require('express');

const app = express();
const SITE_URL = (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Behind the Beanstalk load balancer the visitor's address arrives in a
// header. Trusting one proxy hop makes rate limiting count real visitors.
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Static files are cached for a week. On costly mobile data a repeat visit
// should download almost nothing.
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

// Values every template needs.
app.use((req, res, next) => {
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
app.listen(port, () => console.log(`SR&C site running on port ${port}`));
