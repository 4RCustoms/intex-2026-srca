// Why: Keep permission records and withdrawals inside the authenticated staff workspace.
const express = require('express'); // Why: Use the app's existing router and middleware stack.
const db = require('../../db/knex'); // Why: Save consent evidence and find field stories in PostgreSQL.
const { photos } = require('../../services/photos'); // Why: Limit photo records to assets the public site can actually display.
const mediaConsent = require('../../services/mediaConsent'); // Why: Reuse the same newest-event rule used by public pages.
const staffAuth = require('../../services/staffAuth'); // Why: Enforce the existing viewer and editor role levels.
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

// After saving, go back to the tab the item is on.
function backTo(targetType, notice) {
  return `/admin/consent?notice=${notice}${targetType === 'story' ? '&tab=stories' : ''}`;
}

// Why: Give authenticated staff one place to review photos and field stories.
router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => { // Why: Let every staff role read current consent state.
  try { // Why: Pass database errors through the application's normal error page.
    const [events, storyRows] = await Promise.all([ // Why: Load independent media lists together for a faster admin screen.
      mediaConsent.latestEvents('photo'), // Why: Show the latest permission state for each catalog photo.
      db('field_entries as e').join('projects as p', 'p.project_id', 'e.project_id').where({ 'e.entry_type': 'story' }).select('e.entry_id', 'e.note', 'e.entry_date', 'p.name as project_name', 'p.is_sample').orderBy('e.entry_date', 'desc'), // Why: Give staff context for each story and preserve the sample-data warning.
    ]); // Why: Finish both data reads before preparing the view.
    const photoEvents = new Map(events.map((event) => [event.target_key, event])); // Why: Keep one latest event per catalog key for the template.
    const storyEvents = await mediaConsent.latestEvents('story'); // Why: Load the same history view for story entries.
    const uploads = (await require('../../services/cms/media').listAll()).filter((m) => m.shows_people).map((m) => ({ key: `media:${m.media_id}`, media_id: m.media_id, alt: m.alt_text, thumb: m.thumb, event: photoEvents.get(`media:${m.media_id}`) || null })); // Why: Uploaded photos that show people need the same consent record before they appear publicly.
    const storyEventMap = new Map(storyEvents.map((event) => [event.target_key, event])); // Why: Pair each story row with its current consent state.
    res.set('Cache-Control', 'no-store'); // Why: Keep consent evidence out of shared browser and proxy caches.
    // Why: Photos and stories are separate tabs, each with its own search, so staff do not scroll past one to reach the other.
    const tab = req.query.tab === 'stories' ? 'stories' : 'photos';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const catalog = Object.entries(photos).map(([key, photo]) => ({ key, ...photo, event: photoEvents.get(key) || null }));
    const stories = storyRows.map((story) => ({ ...story, event: storyEventMap.get(story.entry_id) || null }));
    const shown = {
      photos: catalog.filter((p) => matches(q, p.key, p.alt, ...eventText(p.event))),
      uploads: uploads.filter((p) => matches(q, `uploaded photo ${p.media_id}`, p.alt, ...eventText(p.event))),
      stories: stories.filter((s) => matches(q, s.project_name, s.note, s.entry_date && new Date(s.entry_date).toISOString().slice(0, 10), ...eventText(s.event))),
    };
    res.render('admin/consent', { title: 'Story and photo consent | SRCA', description: 'Record and review permission for public stories and photos.', noindex: true, tab, q, totals: { photos: catalog.length + uploads.length, stories: stories.length }, photos: shown.photos, uploads: shown.uploads, stories: shown.stories, notice: req.query.notice === 'saved' ? 'Consent was recorded.' : req.query.notice === 'withdrawn' ? 'The item was withdrawn from public display.' : req.query.notice === 'invalid' ? 'Complete the permission details before saving.' : null }); // Why: Render catalog and story state without exposing unrelated records.
  } catch (error) { // Why: Avoid hiding failures that could otherwise make media appear to have valid consent.
    next(error); // Why: Let the shared handler fail closed when the consent database is unavailable.
  } // Why: Finish the staff list request.
}); // Why: Finish registering the read-only consent workspace.

// Why: Record a new permission event instead of overwriting earlier evidence.
router.post('/:targetType/:targetKey/consent', staffAuth.requireRole('editor'), async (req, res, next) => { // Why: Only editors and admins can add permission records.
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
    if (!consentIsValid || !guardianIsValid) return res.redirect(backTo(targetType, 'invalid')); // Why: Leave the item hidden if any required evidence is missing.
    await db('media_consent_events').insert({ target_type: targetType, target_key: targetKey, event_type: 'consent', consent_given_by: consentGivenBy, consent_recorded_at: consentDate, includes_children: includesChildren, guardian_name: includesChildren ? guardianName : null, guardian_consent_recorded_at: includesChildren ? guardianDate : null, changed_by: req.staffUser.staff_user_id }); // Why: Preserve the consent record and its staff author in the event history.
    res.redirect(backTo(targetType, 'saved')); // Why: Return staff to the updated permission list after saving.
  } catch (error) { // Why: Keep unexpected storage or validation errors in the shared error path.
    next(error); // Why: Never assume consent was recorded when the database write failed.
  } // Why: Finish the permission submission.
}); // Why: Finish registering the consent action.

// Why: Append withdrawal evidence so the newest event removes an item from public output.
router.post('/:targetType/:targetKey/withdraw', staffAuth.requireRole('editor'), async (req, res, next) => { // Why: Restrict public withdrawal actions to editors and admins.
  try { // Why: Validate the target before changing its public visibility.
    const { targetType, targetKey } = req.params; // Why: Keep the withdrawal tied to the item selected in the staff list.
    if (!await knownTarget(targetType, targetKey)) return res.status(404).render('public/message', { title: 'Item not found', description: 'The selected media item does not exist.', noindex: true, heading: 'Item not found', body: 'Return to the consent workspace and choose a listed item.' }); // Why: Do not create a withdrawal event for an unknown item.
    await db('media_consent_events').insert({ target_type: targetType, target_key: targetKey, event_type: 'withdrawal', includes_children: false, changed_by: req.staffUser.staff_user_id }); // Why: Preserve who withdrew the item and let this newest event revoke display permission.
    res.redirect(backTo(targetType, 'withdrawn')); // Why: Confirm the action in the refreshed staff list.
  } catch (error) { // Why: Keep storage failures from being mistaken for successful withdrawal.
    next(error); // Why: Preserve the shared error handling and fail closed.
  } // Why: Finish recording the withdrawal.
}); // Why: Finish registering the withdrawal action.

module.exports = router; // Why: Expose the consent routes for mounting under the authenticated admin router.
