// STAND-IN, replaced by wf/access at merge.
//
// The real file is written by package P1 (branch wf/access). This copy exists
// only so the records branch (wf/records) has the path and the two names the
// contract promises: { router, requireStaff }. It is built on today's code in
// services/fieldSessions.js. Integrator: keep P1's file and drop this one.
//
// On this branch routes/field/index.js still carries its own sign-in routes
// and its own requireStaff (P1 removes them), so nothing requires this file yet.

const express = require('express');
const fieldSessions = require('../../services/fieldSessions');

// Sign-in, sign-out and "who am I" stay in routes/field/index.js until P1's file lands.
const router = express.Router();

// API calls need the field app's own sign-in. A signed-out phone gets 401,
// keeps its reports and shows "Sign in to send".
async function requireStaff(req, res, next) {
  try {
    req.staffUser = await fieldSessions.lookup(req);
    if (!req.staffUser) return res.status(401).json({ error: 'Sign in to send reports.' });
    res.set('Cache-Control', 'no-store');
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { router, requireStaff };
