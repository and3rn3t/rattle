#!/usr/bin/env bash
# Assembles the build context for the checker's image in demo/site/container/context/:
# AnTT's binaries (demo/setup.sh builds them), its library, the exercises, the game's rounds
# and the server.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
ctx=$here/context

for bin in antt antt-core; do
  [[ -x $root/antt/target/release/$bin ]] || { echo "prepare.sh: AnTT is not built: run demo/setup.sh" >&2; exit 1; }
done

rm -rf "$ctx"
mkdir -p "$ctx/antt/bin" "$ctx/demo/exercises" "$ctx/demo/game"
cp "$root"/antt/target/release/{antt,antt-core} "$ctx/antt/bin/"
# -L: some library files are links into antt/third_party.
cp -RL "$root/antt/lib" "$ctx/antt/lib"
cp -R "$root"/demo/exercises/{antt-project.json,src,solutions} "$ctx/demo/exercises/"
cp -R "$root"/demo/game/{antt-project.json,play.py,rounds.json,rounds} "$ctx/demo/game/"
cp "$here"/{Dockerfile,server.py} "$ctx/"
echo "prepare.sh: wrote $(du -sh "$ctx" | cut -f1) to ${ctx#"$root"/}"
