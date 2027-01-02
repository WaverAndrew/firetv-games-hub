#!/bin/bash
# Signs the built app and installs it on the TV. Usage: TV_IP=192.168.x.x ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
TIZEN="${TIZEN_STUDIO:-$HOME/tizen-studio}"
: "${TV_IP:?Set TV_IP to the TV address}"
"$TIZEN/tools/sdb" connect "$TV_IP" >/dev/null
rm -rf build/pkg && mkdir build/pkg
"$TIZEN/tools/ide/bin/tizen" package -t wgt -s "${TIZEN_PROFILE:-TvGames}" -o "$PWD/build/pkg" -- "$PWD/build/tv" | tail -1
mv build/pkg/*.wgt build/pkg/app.wgt  # the installer rejects file names with spaces
"$TIZEN/tools/ide/bin/tizen" install -n app.wgt -s "$TV_IP:26101" -- "$PWD/build/pkg" | tail -8
