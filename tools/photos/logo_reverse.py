"""Builds the white logo files that sit on dark backgrounds from the new mark.

Run from the repo root:
    python3 tools/photos/logo_reverse.py path/to/new-mark.png

Writes:
    public/img/brand/logo-white-2.webp   header and footer of the public site
    public/img/brand/mark-white-96.png   top bar of the field app

Why new file names: browsers and the field app keep the old files for a long
time. A new name makes every phone fetch the new logo on its next visit. The
old files stay in place so nothing that still points at them breaks.
"""
import sys

from PIL import Image

OUT = 'public/img/brand'
OLD_LOGO = f'{OUT}/logo-white.webp'
# Alpha at or below this is treated as empty. The mark file has a faint
# haze (alpha 2) across its whole canvas, which would stop the trim below
# from finding the real edge of the art.
HAZE = 4


def clean_mark(path):
    """The mark cut down to its art, with the faint haze around it removed."""
    mark = Image.open(path).convert('RGBA')
    alpha = mark.getchannel('A').point(lambda a: 0 if a <= HAZE else a)
    mark.putalpha(alpha)
    return mark.crop(alpha.getbbox())


def runs(alpha, width, height):
    """Runs of columns that hold any ink, as (first, last) pairs."""
    found, start = [], None
    for x in range(width):
        inked = alpha.crop((x, 0, x + 1, height)).getextrema()[1] > 0
        if inked and start is None:
            start = x
        if not inked and start is not None:
            found.append((start, x - 1))
            start = None
    if start is not None:
        found.append((start, width - 1))
    return found


def horizontal(mark):
    old = Image.open(OLD_LOGO).convert('RGBA')
    # Ignore near-clear pixels: the old file has soft edges that would make
    # the old mark measure taller than it looks.
    alpha = old.getchannel('A').point(lambda a: 0 if a <= 8 else a)
    # The old file is: a stray speck at the far left, the old mark, a gap,
    # then the wordmark. The old mark is the first wide run of inked columns
    # and the wordmark starts at the next run. Measured, not guessed, so this
    # still works if the old file is ever rebuilt at another size.
    wide = [r for r in runs(alpha, old.width, old.height) if r[1] - r[0] > 20]
    old_mark, word_start = wide[0], wide[1][0]
    mark_rows = alpha.crop((old_mark[0], 0, old_mark[1] + 1, old.height)).getbbox()
    mark_height = mark_rows[3] - mark_rows[1]
    gap = word_start - old_mark[1] - 1

    wordmark = old.crop((word_start, 0, old.width, old.height))
    word_rows = alpha.crop((word_start, 0, old.width, old.height)).getbbox()
    word_centre = (word_rows[1] + word_rows[3]) / 2

    # Same height as the old mark so the logo does not look bigger or smaller
    # in the header. The new mark is a little wider than the old one, so it is
    # placed to end where the old one ended and the gap to the words is kept.
    width = round(mark.width * mark_height / mark.height)
    small = mark.resize((width, mark_height), Image.LANCZOS)
    # Same canvas size as the old file: the CSS boxes were sized for it.
    logo = Image.new('RGBA', old.size, (0, 0, 0, 0))
    left = max(0, word_start - gap - width)
    # Centre the mark on the words, so the two read as one line.
    logo.paste(small, (left, round(word_centre - mark_height / 2)))
    logo.paste(wordmark, (word_start, 0))
    # Lossless: lossy WebP leaves a grey fringe on thin white lines over navy.
    logo.save(f'{OUT}/logo-white-2.webp', 'WEBP', lossless=True, method=6)
    print('logo-white-2.webp', logo.size)


def field_mark(mark):
    # 96 px is three times the 32 px slot in the field app bar, sharp on
    # every phone screen. The mark is not square, so it is centred on a square
    # clear canvas instead of being stretched.
    side = 96
    scale = side / max(mark.size)
    small = mark.resize((round(mark.width * scale), round(mark.height * scale)), Image.LANCZOS)
    square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    square.paste(small, ((side - small.width) // 2, (side - small.height) // 2))
    square.save(f'{OUT}/mark-white-96.png', optimize=True)
    print('mark-white-96.png', square.size)


if __name__ == '__main__':
    art = clean_mark(sys.argv[1])
    horizontal(art)
    field_mark(art)
