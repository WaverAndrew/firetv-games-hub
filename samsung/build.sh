#!/bin/bash
# Builds the Samsung TV app (build/tv, unsigned) and the phone controller page (build/phone).
set -euo pipefail
cd "$(dirname "$0")"
PHONE_URL="${PHONE_URL:?Set PHONE_URL to the https address where build/phone is hosted}"
[ -d node_modules ] || npm install
rm -rf build && mkdir -p build/tv build/phone/fonts
shim="$PWD/games/shims/node.mjs"
opts=(--bundle --format=iife --minify --define:PHONE_URL="\"$PHONE_URL\"" --log-override:empty-import-meta=silent
  --alias:node:crypto="$shim" --alias:node:fs="$shim" --alias:node:path="$shim" --alias:node:url="$shim")
npx esbuild games/main.mjs "${opts[@]}" --target=chrome85 --outfile=build/tv/app.js
npx esbuild phone/phone-main.mjs "${opts[@]}" --target=es2020 --outfile=build/phone/phone.js
npx esbuild menu/home.mjs "${opts[@]}" --target=chrome85 --outfile=build/tv/home.js
npx esbuild phone/setup.mjs "${opts[@]}" --target=es2020 --outfile=build/phone/setup.js

sed 's#url("/fonts/#url("#' ../public/tv.css | cat - games/standalone.css > build/tv/tv.css
sed -e 's#href="/tv.css"#href="tv.css"#' -e 's#<script type="module" src="/tv.js">#<script src="app.js">#' ../public/tv.html > build/tv/games.html
cp menu/home.html build/tv/index.html
cp -R menu/home.css menu/logos build/tv/
cp phone/setup.html build/phone/
cp ../public/fonts/Outfit.ttf app/config.xml app/icon.png build/tv/

{ cat ../public/phone.css; echo '#p-tab-store, #tilt-https-bar { display: none !important; }'; } > build/phone/phone.css
sed -e 's#<script type="module" src="phone.js">#<script src="phone.js">#' -e '/conn-label/s#Live#Connecting…#' ../public/phone.html > build/phone/index.html
cp ../public/fonts/Outfit.ttf build/phone/fonts/
echo "Built samsung/build/tv and samsung/build/phone"
