// Why: Serve catalog images only while their newest consent event allows display.
const express = require('express'); // Why: Use the app's existing routing layer for image requests.
const path = require('node:path'); // Why: Build a filesystem path only after the key and width are validated.
const { photos } = require('../../services/photos'); // Why: Limit requests to catalog keys and generated image widths.
const mediaConsent = require('../../services/mediaConsent'); // Why: Check the same current permission state as page rendering.
const router = express.Router(); // Why: Mount this narrow route before the general static file server.

// Why: Direct image URLs must follow the same consent and withdrawal rules as page markup.
router.get('/:filename', async (req, res, next) => { // Why: Resolve only one safe catalog filename per request.
  try { // Why: Fail closed if consent cannot be checked.
    const match = /^(.+)-(\d+)\.webp$/.exec(req.params.filename); // Why: Accept only generated WebP filenames with an explicit width.
    if (!match || !Object.prototype.hasOwnProperty.call(photos, match[1]) || !photos[match[1]].widths.includes(Number(match[2]))) return res.status(404).type('text/plain').send('Not found'); // Why: Refuse paths that are not in the maintained photo catalog.
    const activePhotoKeys = await mediaConsent.visibleCatalogKeys(); // Supplied photos are served unless staff withdrew them.
    if (!activePhotoKeys.has(match[1])) return res.status(404).type('text/plain').send('Not found'); // Why: Make missing or withdrawn permissions unavailable by direct URL.
    res.set('Cache-Control', 'private, no-cache'); // Why: The browser may keep the photo but must ask this route before each use, so a withdrawn photo stops showing at once and an unchanged one is not downloaded again. Shared caches may not keep it.
    res.sendFile(path.join(__dirname, '../../public/img/photos', req.params.filename), (error) => { if (error) next(error); }); // Why: Serve only the validated file through a consent-checked route.
  } catch (error) { // Why: Keep database and file errors in the app's regular error handler.
    next(error); // Why: Never fall through to static serving when consent lookup fails.
  } // Why: Finish checking a catalog photo request.
}); // Why: Finish registering the protected photo route.

// Why: Keep nested or unknown image paths from falling through to express.static.
router.use((req, res) => res.status(404).type('text/plain').send('Not found')); // Why: Deny every path that was not handled by the consent-checked filename route.

module.exports = router; // Why: Expose the media handler for app.js to mount before static files.
