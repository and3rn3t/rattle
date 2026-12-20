#!/usr/bin/env bash
# Plays Proof or Bust in a real browser (game.e2e.mjs), against the built pages and the real
# checker, so that every answer in the test comes from AnTT. It builds and starts the checker's
# container as container/test.sh does, and serves the pages with serve.mjs, which stands in
# for the Worker.
#
# Needs Docker, the pages and the context from build.sh, and Playwright's Chromium
# (`npx playwright install chromium`). To use another Chromium, set CHROMIUM to its path.
# With WEBKIT=1 it also plays a short game in WebKit, Safari's engine
# (`npx playwright install --with-deps webkit`); without it, that scenario is skipped.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
site=$(cd "$here/../.." && pwd)
checker_port=${CHECKER_PORT:-18081}
port=${PORT:-18082}

[[ -f $site/public/game.html && -f $site/container/context/Dockerfile ]] ||
  { echo "run.sh: run demo/site/build.sh first" >&2; exit 2; }

docker build -q -t rattle-demo-checker "$site/container/context" >/dev/null
# About the size of the "basic" instance that the Worker starts.
id=$(docker run -d --rm --memory 1g --cpus 0.25 -p "127.0.0.1:$checker_port:8080" rattle-demo-checker)
PORT=$port CHECKER=http://127.0.0.1:$checker_port node "$here/serve.mjs" &
server=$!
trap 'kill "$server" 2>/dev/null || true; docker stop "$id" >/dev/null' EXIT

up() { for _ in $(seq 50); do curl -sf "$1" >/dev/null && return; sleep 0.2; done; echo "run.sh: no answer from $1" >&2; return 1; }
up "http://127.0.0.1:$checker_port/health"
up "http://127.0.0.1:$port/game"

GAME_URL=http://127.0.0.1:$port node --test "$here/game.e2e.mjs"
