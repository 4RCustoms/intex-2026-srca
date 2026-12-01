#!/bin/sh
# Renders the share images from the HTML templates in this folder, using the
# site's own logo and lead photo, so they always match the brand.
# Needs Google Chrome (macOS path below) and an internet connection for the font.
# Run from the repository root:  sh tools/share-images/render.sh
set -e
cd "$(dirname "$0")"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
ROOT=$(cd ../.. && pwd)
OUT="$ROOT/public/img/share"
TMP=$(mktemp -d)
LOGO="file://$ROOT/public/img/brand/logo-white.webp"
PHOTO="file://$ROOT/public/img/photos/community-beach-1600.webp"

render() { # name width height
  # Fill in the logo and photo addresses, then screenshot at the exact size.
  node -e '
    const fs = require("fs");
    const [src, dst, logo, photo] = process.argv.slice(1);
    fs.writeFileSync(dst, fs.readFileSync(src, "utf8").replaceAll("__LOGO__", logo).replaceAll("__PHOTO__", photo));
  ' "$1.html" "$TMP/$1.html" "$LOGO" "$PHOTO"
  cp shared.css "$TMP/"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --allow-file-access-from-files \
    --virtual-time-budget=5000 --window-size="$2,$3" --screenshot="$TMP/$1.png" "file://$TMP/$1.html" >/dev/null 2>&1
  # JPEG at quality 74 keeps each image small enough for slow connections.
  sips -s format jpeg -s formatOptions 74 "$TMP/$1.png" --out "$OUT/$1.jpg" >/dev/null
  echo "$1.jpg: $(wc -c < "$OUT/$1.jpg") bytes"
}

render link-preview 1200 630
render story 1080 1920
rm -rf "$TMP"
