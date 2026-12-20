#!/usr/bin/env bash
# Prints the key of the sources that the rattle compiler is built from: the git trees of rattle/,
# antt/ and x86-model/. A prebuilt compiler is published under this key (demo/release.sh), so that
# demo/setup.sh --full only downloads one that was built from exactly these sources.
#
# Fails if those folders have uncommitted changes, since no published compiler can match them.

set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain -- rattle antt x86-model)" ]; then
  echo "rattle/, antt/ or x86-model/ has uncommitted changes, so no published compiler matches them" >&2
  exit 1
fi
git rev-parse HEAD:rattle HEAD:antt HEAD:x86-model | sha256sum | cut -c1-16
