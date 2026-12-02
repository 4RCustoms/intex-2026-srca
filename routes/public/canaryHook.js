// Canary AWS key: a free Canarytokens.org AWS key that opens nothing. It sits
// where a leaked .env file or copy of the code would expose it. Anyone who
// finds it and tries it with AWS makes Canarytokens call this address, and the
// admin Security page shows "(canary AWS key used)" next to the decoy hits.
//
// Why a web address and not an email: the alert lands where admins already
// look, and no mailbox is needed (Megan, 2 Dec 2026).
//
// The address carries a long secret from CANARY_WEBHOOK_SECRET, so nobody
// else can add fake alerts. Without the setting, or with a wrong secret, the
// reply is the site's normal "Page not found".
const express = require('express');
const rateLimit = require('express-rate-limit');
const { timingSafeEqual } = require('node:crypto');
const decoys = require('../../services/decoys');

const SECRET = process.env.CANARY_WEBHOOK_SECRET || '';
// Why: Fixed text shown on the Security page. Nothing Canarytokens sends is
// saved, the same as for the decoys: no IP address, no request details.
const EVENT = '(canary AWS key used)';

const router = express.Router();

// Why: A real alert comes a few times at most. Past 30 in 15 minutes, stop
// saving rows so a flood cannot fill the table.
const saveLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: false, legacyHeaders: false, handler: (req, res) => res.sendStatus(200) });

function secretMatches(given) {
  // Why: Under 32 characters is too easy to guess, so the hook stays off.
  if (SECRET.length < 32 || typeof given !== 'string' || given.length !== SECRET.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(SECRET));
}

router.post('/hooks/canarytoken/:secret', (req, res, next) => {
  if (!secretMatches(req.params.secret)) return next(); // falls through to "Page not found"
  saveLimit(req, res, async () => {
    try {
      await decoys.record(EVENT, 'POST');
    } catch {
      console.error('Canary AWS key event could not be saved');
    }
    res.sendStatus(200);
  });
});

module.exports = router;
