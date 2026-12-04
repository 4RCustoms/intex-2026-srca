# SRCA brand guide

Solomon Rise & Care Association. Short name on the site: **SR&C** (write `SR&amp;C` in HTML). Code names, routes and the repo keep "srca". Tagline: **Rising together, caring forever**.

**Character:** warm, real, hopeful. The site is led by SRCA's own photos of people and work, with clean type and calm color around them. Friendly first, and still credible to funders who read closely.

## Logo

A figure with open arms rising over waves, in a square, with a serif wordmark.

| File | Use |
|---|---|
| `public/img/brand/logo.webp` | Horizontal logo on white or light backgrounds |
| `public/img/brand/logo-white-2.webp` | White horizontal logo on photos and dark backgrounds (site header and footer). Carries the new mark |
| `public/img/brand/mark-white-96.png` | White mark alone, for the field app's dark top bar |
| `public/img/brand/logo-white.webp` | The earlier white logo. Kept for the link preview images; not used in the header or footer |
| `public/img/brand/icon-64.png`, `icon-192.png`, `icon-512.png` | Browser tab, phone home screen, schema |

The originals are in `Images/SRCA Brand Guide/` (kept out of git; ask Jordan for the folder). The web files are made by `python3 tools/photos/build.py`. The white horizontal logo is assembled there from the official white mark and the official wordmark, because the brand folder has no white horizontal file. `logo-white-2.webp` and `mark-white-96.png` are made from the new mark by `python3 tools/photos/logo_reverse.py path/to/new-mark.png`.

Do not redraw, recolor or stretch the logo. Keep clear space around it equal to half its height.

## Colors

| Role | Name | Hex | Use |
|---|---|---|---|
| Primary | Deep ocean | `#123C46` | The logo color. Text, dark bands, footer |
| Secondary | Island teal | `#177A70` | Links, menu tab, labels |
| Accent | Sun | `#EBAA3A` | Buttons, one highlighted phrase per heading, big numbers on dark |
| Tint | Lagoon | `#2FB5A6` | Footer waves only (too light for text) |
| Tint | Sky | `#E4F2EF` | Light section backgrounds, form panels |
| Tint | Sand | `#FBF3E3` | Light section backgrounds |
| Neutral | White | `#FFFFFF` | Page background, cards, text on ocean and on photos |
| Neutral | Slate | `#48606A` | Supporting text, captions |
| Error | Deep red | `#A92D3B` | Errors; always with words |

Text pairs that pass 4.5:1: ocean on white, sky, sand or sun; white on ocean or teal; teal on white. Never white text on sun or lagoon. Text over a photo always sits on the dark gradient the `hero` and `intro` styles add.

## Type

- **One family: Outfit** (free, Google Fonts), weights 400 to 600. Fallback: Avenir Next, Segoe UI, Arial.
- Headings are weight 500, tight line height, title case (use `titleCase()` from `services/titleCase.js` for headings built from data). Navigation and buttons are title case too. One phrase in a heading may take the accent color (`<span class="accent">`).
- Lists of three or more use the serial (Oxford) comma: "school, clean water, and jobs".
- Body 17 to 18 px, line height 1.6, lines up to 66 characters.
- Small uppercase labels (`.badge`) with a short sun-colored line before them.
- No visible breadcrumbs; pages open straight on the label and heading.

## Photos

- Use SRCA's real photos. Every photo is listed in `services/photos.js` with its description (alt text) and shown with `views/partials/img.ejs`.
- Show people doing things and work you can see: crews, tanks, classrooms, repaired homes, the office team.
- **Consent:** SRCA supplied these photos for the website. Before a real launch each needs a consent record (a guardian's for every child). Until then, do not use close-up photos of individual children; group and community photos only.
- **Location data is removed** from every photo by the build script. Never upload an original phone photo to the site.
- No stock photos. No staged hardship.
- Sample businesses and projects do not get real photos; they keep the striped "Photo to come" placeholder.

## Motion

Modeled on farmafrica.org, built with our own code and content.

- **Home intro:** a question on a dark background; as the visitor scrolls, the "o" in "home" grows until the photo inside it fills the screen, then the headline fades in.
- **Scroll reveal:** headings, cards and photos rise and fade in as they enter the screen; photos settle from a slight zoom, and the highlighted phrase in a statement gets a sun underline that draws in. Numbers count up once.
- **Mission panel (home):** a dark rounded panel over a photo, with people cut out of a photo standing in front of its lower edge. The photo drifts slower than the page and the people grow up from the bottom edge as it scrolls into view, their feet staying on it. Cut-outs are made with `tools/photos/cutout.swift`.
- **Ring links:** a short link on a dark panel has a sun ring before it that fills in on hover (`.dot-link`).
- **Header:** see-through over a photo with the white logo; turns into a white bar once scrolled past it.
- **Menu:** a tab hangs from the top of the screen and opens a panel that slides down.
- Everything works with scripts off, and all motion is skipped for visitors whose device asks for reduced motion.

## Shapes and layout

- Photos and cards have 14 px rounded corners. Buttons are rectangles with 8 px corners.
- Layered waves in lagoon, sun and teal roll in above the footer on every page. Palm silhouettes appear only on the closing band of the home page.
- 8 px spacing scale: 8, 16, 24, 32, 48, 64, 96. Sections are 64 px apart on phones and 96 px on wider screens.
- Phones: one column, 16 px side margins.

## Voice

Plain, direct, respectful. Facts and specific results over adjectives. Use SRCA's own words for its vision, mission and values; do not paraphrase them into marketing language. Written so a reader with English as a second language understands it the first time.
