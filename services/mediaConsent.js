// Why: Share one definition of current media permission between admin and public pages.
const db = require('../db/knex'); // Why: Read staff-recorded consent events from the project's PostgreSQL connection.

// Why: A later withdrawal or new agreement must replace the prior state for the same item.
async function latestEvents(targetType) { // Why: Keep callers from accidentally displaying stale consent.
  return db('media_consent_events') // Why: Read the append-only history instead of overwriting evidence.
    .distinctOn('target_key') // Why: PostgreSQL returns one current event per item key.
    .where({ target_type: targetType }) // Why: Keep photo and story keys in separate namespaces.
    .orderBy([{ column: 'target_key' }, { column: 'media_consent_event_id', order: 'desc' }]); // Why: Make the greatest event ID the current decision.
} // Why: Finish the current-event lookup.

// Why: Public pages should receive only keys whose newest decision is consent.
async function activeKeys(targetType) { // Why: Centralize the fail-closed visibility rule.
  const events = await latestEvents(targetType); // Why: Resolve the current permission before rendering public media.
  return new Set(events.filter((event) => event.event_type === 'consent').map((event) => event.target_key)); // Why: A withdrawal event removes its item from the active set.
} // Why: Finish building the active media key set.

module.exports = { activeKeys, latestEvents }; // Why: Expose only the shared consent lookups needed by route handlers.
