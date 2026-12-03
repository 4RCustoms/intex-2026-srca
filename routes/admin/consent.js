// Why: Keep permission records and withdrawals inside the authenticated staff workspace.
const express = require('express'); // Why: Use the app's existing router and middleware stack.
const db = require('../../db/knex'); // Why: Save consent evidence and find field stories in PostgreSQL.
const { photos } = require('../../services/photos'); // Why: Limit photo records to assets the public site can actually display.
const mediaConsent = require('../../services/mediaConsent'); // Why: Reuse the same newest-event rule used by public pages.
const staffAuth = require('../../services/staffAuth'); // Why: Enforce the existing viewer and editor role levels.
const viewAudit = require('../../services/viewAudit'); // Record who opened which page.
const library = require('../../services/cms/library'); // Why: Photo consent is recorded from the Media page, so answers go back there.
const audit = require('../../services/cms/audit'); // Why: Each consent change is a line in the staff change log.
const router = express.Router(); // Why: Mount this feature under the existing admin route tree.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/; // Why: Accept only unambiguous calendar dates from staff forms.

// Why: Normalize the two supported target types before looking up or changing consent.
async function knownTarget(targetType, targetKey) { // Why: Prevent consent records from referring to arbitrary public content.
  if (targetType === 'photo' && /^media:\d+$/.test(targetKey)) return Boolean(await db('cms_media').where({ media_id: Number(targetKey.slice(6)) }).first('media_id')); // Why: Uploaded photos from the media library use media:<id> keys and must still exist.
  if (targetType === 'photo') return Object.prototype.hasOwnProperty.call(photos, targetKey); // Why: A photo must exist in the site's maintained catalog.
  if (targetType !== 'story' || !/^[0-9a-f-]{36}$/i.test(targetKey)) return false; // Why: Stories use the field app's UUID identifiers.
  return Boolean(await db('field_entries as e').join('projects as p', 'p.project_id', 'e.project_id').where({ 'e.entry_id': targetKey, 'e.entry_type': 'story', 'p.is_sample': false }).first()); // Why: A story must be real project content rather than labeled sample data.
} // Why: Finish target validation before any consent action.

// Search: every word typed must appear somewhere in the item's text (any case).
function matches(q, ...fields) {
  if (!q) return true;
  const text = fields.filter(Boolean).join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

// Who gave consent is searchable too.
function eventText(event) {
  return event ? [event.consent_given_by, event.guardian_name] : [];
}

// After saving: a story goes back to the Stories tab. A photo goes back to the
// Media page with its details open, because that is where its form is, unless
// the action came from the Photos tab here (the form says from=consent).
function backTo(req, targetType, targetKey, notice) {
  if (targetType === 'story') return `/admin/consent?tab=stories&notice=${notice}`;
  if (req.body?.from === 'consent') return `/admin/consent?tab=photos&notice=${notice}`;
  const openId = /^media:\d+$/.test(targetKey) ? `m${targetKey.slice(6)}` : `site-${targetKey}`;
  return library.address(req.body?.back, { saved: 'consent', withdrawn: 'withdrawn', invalid: 'consentInvalid' }[notice], openId);
}

// Why: The audit log sorts photo changes under "media_"; a story gets its own name.
const auditAction = (targetType, what) => `${targetType === 'story' ? 'story' : 'media'}_consent_${what}`;

// Why: One page, two tabs (Kyle's admin-v2 Consent page). Photos is a list over the same
// media_consent_events records the Media page writes; consent for a photo is still recorded
// on Media, and "View" opens that photo there. Stories are recorded and withdrawn here.
const NOTICES = { photos: { withdrawn: 'Consent withdrawn. The photo is hidden from the website.' }, stories: { saved: 'Consent was recorded.', withdrawn: 'The story was withdrawn from the website.', invalid: 'Complete the consent details before saving.' } };
router.get('/', staffAuth.requireRole('viewer'), viewAudit.opened('Consent'), async (req, res, next) => { // Why: Every role may read consent records (Kyle, 3 Dec 2026).
  try { // Why: Pass database errors through the application's normal error page.
    const tab = req.query.tab === 'stories' ? 'stories' : 'photos';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const [media, storyRows, storyEvents] = await Promise.all([ // Why: Both tabs show their count, so both lists are read.
      library.list(library.readQuery({}), { withRecords: true }), // Why: The same list, flags and consent state the Media page shows.
      db('field_entries as e').join('projects as p', 'p.project_id', 'e.project_id').where({ 'e.entry_type': 'story' }).select('e.entry_id', 'e.note', 'e.entry_date', 'e.story_title', 'p.name as project_name', 'p.is_sample').orderBy('e.entry_date', 'desc'), // Why: Give staff context for each story and preserve the sample-data warning.
      mediaConsent.latestEvents('story'), // Why: Show the latest permission state for each story.
    ]);
    // Why: A photo belongs here when it shows people, or when anyone ever recorded or withdrew consent for it.
    const photoRows = media.all.filter((item) => item.shows_people || item.consentStatus === 'recorded' || item.consentStatus === 'withdrawn');
    const storyEventMap = new Map(storyEvents.map((event) => [event.target_key, event])); // Why: Pair each story row with its current consent state.
    const stories = storyRows.map((story) => ({ ...story, event: storyEventMap.get(story.entry_id) || null }));
    const shownPhotos = photoRows.filter((p) => matches(q, p.name, p.alt, p.consent && p.consent.given_by, p.consent && p.consent.guardian_name));
    const shownStories = stories.filter((s) => matches(q, s.project_name, s.story_title, s.note, s.entry_date && new Date(s.entry_date).toISOString().slice(0, 10), ...eventText(s.event)));
    res.set('Cache-Control', 'no-store'); // Why: Keep consent evidence out of shared browser and proxy caches.
    res.render('admin/consent', { title: 'Consent | SR&C staff', description: 'Who agreed to each public photo and story.', noindex: true, tab, q, photos: shownPhotos, stories: shownStories, counts: { photos: photoRows.length, stories: stories.length }, notice: NOTICES[tab][req.query.notice] || null, noticeIsError: req.query.notice === 'invalid' });
  } catch (error) { // Why: Avoid hiding failures that could otherwise make an item appear to have valid consent.
    next(error); // Why: Let the shared handler fail closed when the consent database is unavailable.
  }
});

// Why: Record a new permission event instead of overwriting earlier evidence.
router.post('/:targetType/:targetKey/consent', staffAuth.requireRole('admin'), async (req, res, next) => { // Why: Only admins add permission records (the Consent area's level before viewers could read it).
  try { // Why: Validate all submitted evidence before writing a public-visibility decision.
    const { targetType, targetKey } = req.params; // Why: Bind the form action to the selected catalog item.
    if (!await knownTarget(targetType, targetKey)) return res.status(404).render('public/message', { title: 'Item not found', description: 'The selected media item does not exist.', noindex: true, heading: 'Item not found', body: 'Return to the consent workspace and choose a listed item.' }); // Why: Refuse unsupported keys even if a request is edited manually.
    const consentGivenBy = typeof req.body.consent_given_by === 'string' ? req.body.consent_given_by.trim() : ''; // Why: Keep the permission source as plain bounded text.
    const consentDate = typeof req.body.consent_recorded_at === 'string' ? req.body.consent_recorded_at : ''; // Why: Preserve the staff-entered date for explicit validation.
    const childChoice = typeof req.body.includes_children === 'string' ? req.body.includes_children : ''; // Why: Require staff to choose whether children appear instead of defaulting to no.
    const includesChildren = req.body.includes_children === 'yes'; // Why: Require guardian evidence whenever staff say children appear.
    const guardianName = typeof req.body.guardian_name === 'string' ? req.body.guardian_name.trim() : ''; // Why: Do not coerce unexpected form values into names.
    const guardianDate = typeof req.body.guardian_consent_recorded_at === 'string' ? req.body.guardian_consent_recorded_at : ''; // Why: Validate the guardian's permission date separately.
    const isRealDate = (value) => { const date = new Date(`${value}T00:00:00Z`); return DATE_PATTERN.test(value) && !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value; }; // Why: Reject impossible dates that JavaScript would otherwise normalize.
    const consentIsValid = consentGivenBy.length > 0 && consentGivenBy.length <= 120 && isRealDate(consentDate) && ['yes', 'no'].includes(childChoice); // Why: Require a named permission source, real date and explicit child review.
    const guardianIsValid = !includesChildren || (guardianName.length > 0 && guardianName.length <= 120 && isRealDate(guardianDate)); // Why: A child's media cannot be published without documented guardian permission.
    if (!consentIsValid || !guardianIsValid) return res.redirect(backTo(req, targetType, targetKey, 'invalid')); // Why: Leave the item hidden if any required evidence is missing.
    await db('media_consent_events').insert({ target_type: targetType, target_key: targetKey, event_type: 'consent', consent_given_by: consentGivenBy, consent_recorded_at: consentDate, includes_children: includesChildren, guardian_name: includesChildren ? guardianName : null, guardian_consent_recorded_at: includesChildren ? guardianDate : null, changed_by: req.staffUser.staff_user_id }); // Why: Preserve the consent record and its staff author in the event history.
    // Why: Recording consent for a photo also shows it on the website, so staff do
    // not have to switch it on as a second step (owner's decision, 3 Dec 2026).
    // One of SR&C's own photos with no site_photos row is already on.
    if (targetType === 'photo' && targetKey.startsWith('media:')) await db('cms_media').where({ media_id: Number(targetKey.slice(6)) }).update({ in_use: true });
    else if (targetType === 'photo') await db('site_photos').where({ photo_key: targetKey }).update({ in_use: true, updated_by: req.staffUser.staff_user_id, updated_at: db.fn.now() });
    await audit(req, auditAction(targetType, 'recorded'), targetType, targetKey, { includes_children: includesChildren }); // Why: The log says who recorded consent; the names stay in media_consent_events.
    res.redirect(backTo(req, targetType, targetKey, 'saved')); // Why: Return staff to the item they were working on.
  } catch (error) { // Why: Keep unexpected storage or validation errors in the shared error path.
    next(error); // Why: Never assume consent was recorded when the database write failed.
  } // Why: Finish the permission submission.
}); // Why: Finish registering the consent action.

// Why: Append withdrawal evidence so the newest event removes an item from public output.
router.post('/:targetType/:targetKey/withdraw', staffAuth.requireRole('admin'), async (req, res, next) => { // Why: Only admins withdraw consent (the Consent area's level before viewers could read it).
  try { // Why: Validate the target before changing its public visibility.
    const { targetType, targetKey } = req.params; // Why: Keep the withdrawal tied to the item selected in the staff list.
    if (!await knownTarget(targetType, targetKey)) return res.status(404).render('public/message', { title: 'Item not found', description: 'The selected media item does not exist.', noindex: true, heading: 'Item not found', body: 'Return to the consent workspace and choose a listed item.' }); // Why: Do not create a withdrawal event for an unknown item.
    await db('media_consent_events').insert({ target_type: targetType, target_key: targetKey, event_type: 'withdrawal', includes_children: false, changed_by: req.staffUser.staff_user_id }); // Why: Preserve who withdrew the item and let this newest event revoke display permission.
    await audit(req, auditAction(targetType, 'withdrawn'), targetType, targetKey); // Why: The log says who withdrew it and when.
    res.redirect(backTo(req, targetType, targetKey, 'withdrawn')); // Why: Confirm the action on the page staff came from.
  } catch (error) { // Why: Keep storage failures from being mistaken for successful withdrawal.
    next(error); // Why: Preserve the shared error handling and fail closed.
  } // Why: Finish recording the withdrawal.
}); // Why: Finish registering the withdrawal action.

module.exports = router; // Why: Expose the consent routes for mounting under the authenticated admin router.
