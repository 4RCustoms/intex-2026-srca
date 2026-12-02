# Design fixes to do

From Jordan's review of the photo-led design (merged in #10), 30 Nov 2026. Not started.

## Bugs

1. **Home intro gets stuck when scrolling back up.** Scrolling back to the top leaves the question frozen and cut off part way down the screen (last line clipped, photo half-showing in the "o"). Reproduce: scroll past the intro, then scroll back up. Likely in the pinned-stage logic in `public/js/site.js` (intro section) and the `.js .intro` rules in `public/css/site.css`.

## Home intro

2. **Keep a face centred in the "o" at every zoom level.** At small sizes the circle shows the middle of the photo, often no face. Give the lead photo a focal point (a person's face) and move the photo so that point sits under the circle from start to finish.

## Header and logo

3. **Use a logo file that isn't faded.** The white mark (and the white logo built from it) looks washed out. Pick a crisp file from `Images/SRCA Brand Guide/` (try `srac-logo-reverse-stacked.png` on dark, `srac-logo-primary-horizontal.png` on white) and rebuild with `tools/photos/build.py`.
4. **Move the menu tab from the centre to the right, next to "Get involved".** So the header is not a copy of farmafrica.org.

## Footer

5. **Put the share feature in the footer**, in the empty bottom corner, instead of its own section. Rethink the buttons: one "Share" action (phone share sheet where available) rather than separate Instagram / TikTok / X / Facebook buttons. Needs more design thought.

## Story and images

6. **Every page has at least one photo.** Reuse photos where needed. Pages with none now: Businesses, each business, Impact map, Accountability, Get involved, University projects, Contact, Privacy.
7. **The whole site tells one story** about a "why" bigger than SRCA, and should move people. Write the thread first (who the families are, what changes for them, why it matters), then fit each page to it.

## Links

8. **Photo next to a button links to the same page as the button.** Not an SEO problem if done right: give the photo link `tabindex="-1"` and `aria-hidden="true"` so keyboard and screen-reader users get one link, not two, and keep the button as the real link.
9. **Link out to The Church of Jesus Christ of Latter-day Saints, Nu Skin and doTERRA** where they are named (About, founders). Check each URL opens before adding.

## Contact

10. **Restructure Contact for conversion.** Form first and short, a named person with a photo, the reply-time promise next to the button, phone and email as a quieter second option.
