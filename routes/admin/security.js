// Security page: what the decoy URLs have caught. Every role reads it (Kyle, 3 Dec 2026); opens are
// recorded in the audit log.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.
const { CANARY_CONTACT_EMAIL } = require('../../services/canary');

const router = express.Router();

// The Security tab (/admin/security): decoy hits and the canary contact.
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Security'), async (req, res, next) => {
  try {
    // Why: A week is enough to see a pattern without loading every old row.
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [byPath, latest, canaryRow] = await Promise.all([
      db('security_decoy_events').where('created_at', '>=', since).select('decoy_path').count({ hits: 'decoy_event_id' }).max({ last_hit: 'created_at' }).groupBy('decoy_path').orderBy('hits', 'desc'),
      // Why: Path, method and time only, capped at 50 rows, so the page stays quick however many hits there are.
      db('security_decoy_events').select('decoy_path', 'http_method', 'created_at').orderBy('created_at', 'desc').limit(50),
      // Why: This page is the one internal place that says which contact is the canary.
      CANARY_CONTACT_EMAIL ? db('contacts').where({ email: CANARY_CONTACT_EMAIL }).select('contact_id').first() : null,
    ]);
    res.render('admin/security', {
      title: 'Security | SR&C staff',
      description: 'Requests caught by the decoy URLs.',
      noindex: true,
      byPath: byPath.map((row) => ({ ...row, hits: Number(row.hits) })),
      latest,
      canary: { email: CANARY_CONTACT_EMAIL, contactId: canaryRow ? canaryRow.contact_id : null },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
