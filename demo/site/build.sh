#!/usr/bin/env bash
# Prepares the demo website for `npx cf deploy`: compiles the game (game/build.sh, which needs
# Rust), writes the pages to demo/site/public/ and the playground's container to
# demo/site/container/context/. It runs part 1 of the tour for real, so AnTT must be built
# (demo/setup.sh). Set TOUR_OUTPUT to a file of the tour's output to skip that.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)

[[ -d $here/node_modules ]] || (cd "$here" && npm ci --no-audit --no-fund)

if [[ -z ${TOUR_OUTPUT:-} ]]; then
  TOUR_OUTPUT=$(mktemp)
  trap 'rm -f "$TOUR_OUTPUT"' EXIT
  echo "build.sh: running the tour"
  (cd "$root" && NO_PAUSE=1 TERM=dumb demo/tour.sh >"$TOUR_OUTPUT" 2>&1) || {
    cat "$TOUR_OUTPUT"
    echo "build.sh: the tour failed" >&2
    exit 1
  }
fi
"$here/game/build.sh"
TOUR_OUTPUT=$TOUR_OUTPUT node "$here/build.mjs"
"$here/container/prepare.sh"
