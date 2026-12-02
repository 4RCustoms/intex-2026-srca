"""Turns the photos and logos SRCA sent into small web files.

Run from the repository root:  python3 tools/photos/build.py
Needs: Pillow (pip install pillow), cwebp (brew install webp), macOS sips.

Why a script: the originals are 40 MB of phone photos. Each one here is
resized, saved as WebP, and has its metadata removed. Phone photos carry the
GPS position where they were taken, which would publish where families live.
The originals stay in Images/ (not committed).
"""
import os, subprocess, tempfile
from PIL import Image, ImageOps

SRC = 'Images/Solomon Rises materials to share with students'
BRAND = 'Images/SRCA Brand Guide'
OUT = 'public/img/photos'
BRAND_OUT = 'public/img/brand'

# name: (source file, widths to make, quality)
PHOTOS = {
    'community-beach': ('Corey & Janis - 2.jpeg', [800, 1200, 1600], 62),
    'village-water': ('att.UiJVnUxLEF1zL5r02HqUHISaymgTZj9rLZjY2UYJNfM.JPG', [800, 1400], 62),
    'school-uniforms': ('Education - 2.JPG', [480, 960, 1400], 64),
    'classroom': ('Education - 1.JPG', [480, 960], 64),
    'water-tank-sink': ('Water Tank - 3.JPG', [480, 960, 1400], 64),
    'water-tank-crew': ('IMG_8955.HEIC', [480, 960], 64),
    'wash-station': ('WASH Station.JPG', [480, 800], 64),
    'home-before': ('Home Repair - Before.JPG', [480, 900], 64),
    'home-after': ('Home Repair - After.JPG', [480, 900], 68),
    'home-construction': ('Home Construction.JPG', [480, 800], 64),
    # The full photo behind the home page cut-out; used framed instead of the cut-out (2026-12-01).
    'girl-baby': ('IMG_3522.JPG', [480, 800], 66),
    'work-crew': ('IMG_8953.HEIC', [480, 960, 1400], 64),
    'laying-pipe': ('IMG_8962.HEIC', [480, 800], 64),
    'business-class': ('Small business classes.JPG', [480, 960, 1400], 64),
    'field-officers': ('Field Officers.JPG', [480, 800], 66),
    'office-team': ('Office Team.HEIC', [480, 960, 1400], 64),
    'founders': ('Corey & Janis - 1.JPG', [480, 900], 66),
    # Portrait Brook sent on 2 Dec 2026 for Board and Leadership.
    'founders-portrait': ('Corey & Janis - portrait.jpeg', [240, 480, 800], 68),
    # Unsplash landscapes Brook sent on 2 Dec 2026 for the scenic page backgrounds.
    'island-reef': ('vicki-garside-ejU8BDQbBk8-unsplash.jpg', [800, 1200, 1600], 62),
    'lagoon-island': ('pexels-slimmars-13-197677686-13828642.jpg', [800, 1200, 1600], 62),
    'coast-aerial': ('gilly-tanabose-o7oV-rGy53Y-unsplash.jpg', [800, 1200, 1600], 62),
    'stilt-houses': ('snapsaga-CTLGSQfOcu0-unsplash.jpg', [800, 1200, 1600], 62),
    # Sent by Brook as AVIF (2 Dec 2026) for Our Businesses; Pillow 11+ reads AVIF.
    'sea-ripples': ('sea-background_250469-1776.jpg.avif', [740], 62),
    'palm-island': ('pexels-slimmars-13-197677686-13831871.jpg', [800, 1200, 1600], 62),
    'bay-mountains': ('pexels-rdhartdesign-11633996.jpg', [800, 1200, 1600], 62),
    'village-visit': ('EC204BE1-A513-4E1D-B9CA-C657BDBD2599.JPG', [480, 960, 1200, 1600], 64),
}


def load(path):
    """Opens a photo upright with no metadata. HEIC goes through sips first."""
    if path.lower().endswith('.heic'):
        tmp = tempfile.NamedTemporaryFile(suffix='.jpg', delete=False).name
        subprocess.run(['sips', '-s', 'format', 'jpeg', path, '--out', tmp], check=True, capture_output=True)
        path = tmp
    image = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    clean = Image.new('RGB', image.size)  # a fresh image carries no EXIF or GPS
    clean.paste(image)
    return clean


def webp(image, out, quality):
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tmp:
        image.save(tmp.name)
    subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-m', '6', '-metadata', 'none', tmp.name, '-o', out], check=True)
    os.unlink(tmp.name)
    return os.path.getsize(out)


def photos():
    sizes = {}
    for name, (source, widths, quality) in PHOTOS.items():
        image = load(os.path.join(SRC, source))
        for width in widths:
            height = round(image.height * width / image.width)
            small = image.resize((width, height), Image.LANCZOS)
            size = webp(small, f'{OUT}/{name}-{width}.webp', quality)
            print(f'{name}-{width}.webp  {width}x{height}  {size // 1024} KB')
        sizes[name] = (image.width, image.height)
    return sizes


def trim(image):
    """Crops away empty transparent space around a logo."""
    return image.crop(image.getchannel('A').getbbox())


def logos():
    horizontal = trim(Image.open(f'{BRAND}/srac-logo-primary-horizontal.png').convert('RGBA'))
    mark_white = trim(Image.open(f'{BRAND}/srac-mark-reverse.png').convert('RGBA'))
    mark = trim(Image.open(f'{BRAND}/srac-mark-primary.png').convert('RGBA'))

    # The brand folder has no white horizontal logo, which the header needs over
    # photos. Build it from the two official files: the white mark, plus the
    # wordmark from the horizontal logo recolored to white (it is one flat color).
    # Find the empty gap between the mark and the wordmark: the first run of
    # fully transparent columns after the left edge.
    alpha = horizontal.getchannel('A')
    columns = [alpha.crop((x, 0, x + 1, horizontal.height)).getextrema()[1] for x in range(horizontal.width)]
    mark_end = next(x for x in range(10, horizontal.width) if columns[x] == 0)
    word_start = next(x for x in range(mark_end, horizontal.width) if columns[x] > 0)
    wordmark = horizontal.crop((word_start, 0, horizontal.width, horizontal.height))
    white = Image.new('RGBA', wordmark.size, (255, 255, 255, 0))
    white.putalpha(wordmark.getchannel('A'))
    reverse = Image.new('RGBA', horizontal.size, (0, 0, 0, 0))
    # The white mark is square; fit it to the space the dark mark occupies.
    side = min(mark_end, horizontal.height)
    reverse.paste(mark_white.resize((side, side), Image.LANCZOS), ((mark_end - side) // 2, (horizontal.height - side) // 2))
    reverse.paste(white, (word_start, 0), white)

    for name, image, width in [('logo', horizontal, 560), ('logo-white', reverse, 560)]:
        height = round(image.height * width / image.width)
        size = webp(image.resize((width, height), Image.LANCZOS), f'{BRAND_OUT}/{name}.webp', 90)
        print(f'{name}.webp  {width}x{height}  {size // 1024} KB')

    # Square icons for the browser tab and phone home screen, on white.
    for size in (64, 192, 512):
        icon = Image.new('RGBA', (size, size), (255, 255, 255, 255))
        pad = round(size * 0.08)
        inner = mark.resize((size - 2 * pad, size - 2 * pad), Image.LANCZOS)
        icon.paste(inner, (pad, pad), inner)
        icon.convert('RGB').save(f'{BRAND_OUT}/icon-{size}.png', optimize=True)
        print(f'icon-{size}.png  {os.path.getsize(f"{BRAND_OUT}/icon-{size}.png") // 1024} KB')


if __name__ == '__main__':
    photos()
    logos()
