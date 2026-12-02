"""Cleans the top of the home page cut-out (girl and baby, IMG_3522.JPG).

Apple's person mask also picks up a grey object sitting on her head. Earlier
versions hid it by drawing the head as a smooth oval, which looked rounded
and odd. This removes only the object and keeps her real hair and face edge:
light pixels above her hairline under the object go, and on the forehead side
only cool grey pixels go (skin and hair are warm). Then it frames the result
like the original cut-out (560x1024, subject 516 px wide).

  swift tools/photos/cutout.swift "<Images>/IMG_3522.JPG" /tmp/cut.png
  python3 tools/photos/cutout_clean.py /tmp/cut.png /tmp/clean.png
  cwebp -q 72 -alpha_q 90 -m 6 -metadata none /tmp/clean.png -o public/img/photos/girl-baby-cutout-560.webp

The pixel numbers fit that one photo at 1500x2000.
"""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

src, dst = sys.argv[1], sys.argv[2]
im = np.array(Image.open(src)).astype(np.float32)
r, g, b, a = im[..., 0], im[..., 1], im[..., 2], im[..., 3]
H, W = a.shape
lum = 0.299 * r + 0.587 * g + 0.114 * b
warm = r - b
ys = np.arange(H)[:, None]
xs = np.arange(W)[None, :]
under_object = (xs >= 805) & (ys < 300) & (a > 0) & (lum > 100)
forehead_grey = (xs < 805) & (ys < 320) & (a > 0) & (lum > 95) & (warm < 18)
above_hair = (xs < 805) & (ys < 262)
a[under_object | forehead_grey | above_hair] = 0
fringe = (ys < 320) & (a > 0) & (((xs >= 805) & (ys < 300) & (lum > 80)) | ((xs < 805) & (lum > 75) & (warm < 18)))
a[fringe] *= np.clip((100 - lum[fringe]) / 20, 0, 1)

# Keep only what is joined to her body.
mask = a > 16
seen = np.zeros_like(mask)
queue = deque()
seed = int(H * 0.75)
for x in range(W):
    if mask[seed, x]:
        seen[seed, x] = True
        queue.append((seed, x))
while queue:
    y, x = queue.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        ny, nx = y + dy, x + dx
        if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not seen[ny, nx]:
            seen[ny, nx] = True
            queue.append((ny, nx))
a[~seen] = 0
im[..., 3] = a

out = Image.fromarray(im.astype(np.uint8), 'RGBA')
out = out.crop(out.getbbox())
alpha = out.getchannel('A')
alpha.paste(alpha.crop((0, 0, out.width, 120)).filter(ImageFilter.GaussianBlur(1.6)), (0, 0))
out.putalpha(alpha)
scale = 516 / out.width
part = out.crop((0, 0, out.width, round(1013 / scale))).resize((516, 1013), Image.LANCZOS)
canvas = Image.new('RGBA', (560, 1024), (0, 0, 0, 0))
canvas.alpha_composite(part, (26, 11))
canvas.save(dst)
print('saved', dst)
