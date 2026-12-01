#!/bin/sh
# Renders the share images from the HTML templates in this folder, using the
# site's own logo and palm drawings, so they always match the brand.
# Needs Google Chrome (macOS path below) and an internet connection for fonts.
# Run from the repository root:  sh tools/share-images/render.sh
set -e
cd "$(dirname "$0")"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT=../../public/img/share
TMP=$(mktemp -d)

LOGO=$(sed -n '/<svg/,/<\/svg>/p' ../../views/partials/logo.ejs | tr -d '\n')
PALM=$(sed -n '/<symbol/,/<\/symbol>/p' ../../views/partials/palm.ejs | tr -d '\n')

render() { # name width height
  # Fill in the shared drawings, then screenshot at the exact size.
  node -e '
    const fs = require("fs");
    const [src, dst, logo, palm] = process.argv.slice(1);
    fs.writeFileSync(dst, fs.readFileSync(src, "utf8").replace("__LOGO__", logo).replace("__PALM_SYMBOL__", palm));
  ' "$1.html" "$TMP/$1.html" "$LOGO" "$PALM"
  cp shared.css "$TMP/"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --virtual-time-budget=5000 --window-size="$2,$3" --screenshot="$TMP/$1.png" "file://$TMP/$1.html" >/dev/null 2>&1
  # JPEG at quality 82 keeps each image small enough for slow connections.
  sips -s format jpeg -s formatOptions 82 "$TMP/$1.png" --out "$OUT/$1.jpg" >/dev/null
  echo "$OUT/$1.jpg: $(wc -c < "$OUT/$1.jpg") bytes"
}

render link-preview 1200 630
render story 1080 1920
rm -rf "$TMP"
