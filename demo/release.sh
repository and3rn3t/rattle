#!/usr/bin/env bash
# Packages the rattle compiler that `demo/setup.sh --full --from-source` bootstrapped, so that
# `demo/setup.sh --full` on another checkout of the same sources can download it instead.
#
#   demo/release.sh            writes the release to rattle/build/release/
#   demo/release.sh --publish  also publishes it as a GitHub release, with gh
#
# The release is named after demo/source-key.sh, so only a checkout of the same rattle/, antt/
# and x86-model/ picks it up. It needs python3, and cargo for the crates' licenses.

set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
publish=false
case "${1:-}" in
  '') ;;
  --publish) publish=true ;;
  *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

say "Checking the compiler"
key=$(demo/source-key.sh) || die "Commit your changes first: a release has to match a commit."
bin=rattle/build/rattle
[ -x "$bin" ] || die "There is no compiler at $bin. Build one with demo/setup.sh --full --from-source."
[ -f rattle/build/rattle.source ] || die "Nothing records how $bin was built. Build it with demo/setup.sh --full --from-source."
read -r kind built_key _ < rattle/build/rattle.source
[ "$kind" = bootstrap ] || die "$bin was downloaded, not bootstrapped here. Publish only a compiler that you built."
[ "$built_key" = "$key" ] \
  || die "$bin was built from other sources ($built_key) than this checkout's ($key). Build it again with demo/setup.sh --full --from-source."
if command -v readelf >/dev/null; then
  if grep -q 'program interpreter' <<<"$(readelf -l "$bin")"; then
    die "$bin is not statically linked, so it would not run elsewhere."
  fi
fi
commit=$(git rev-parse HEAD)
sha=$(sha256sum "$bin" | cut -d' ' -f1)
echo "    sources $key, commit $commit"
echo "    SHA-256 $sha"

name=rattle-$key
out=rattle/build/release
stage=$out/$name
rm -rf "$out"
mkdir -p "$stage/licenses"
cp "$bin" "$stage/rattle"

say "Gathering licenses"
# Rattle's and AnTT's own, and those of the projects in their third_party folders.
cp --parents rattle/LICENSE rattle/NOTICE antt/LICENSE antt/NOTICE.md "$stage/licenses/"
find rattle/third_party antt/third_party -type f \
    \( -iname 'LICEN[CS]E*' -o -iname 'COPYING*' -o -iname 'NOTICE*' -o -iname 'UNLICENSE*' \) \
    -exec cp --parents {} "$stage/licenses/" \;
# The binary links AnTT, so also Rust's standard library and musl (Rust's COPYRIGHT covers both),
# and the crates that AnTT uses.
sysroot=$(cd antt && rustc --print sysroot)
mkdir -p "$stage/licenses/rust"
cp -R "$sysroot"/share/doc/rust/COPYRIGHT*.html "$sysroot"/share/doc/rust/licenses "$stage/licenses/rust/" 2>/dev/null \
  || die "No license files in $sysroot/share/doc/rust."
(cd antt && cargo metadata --format-version 1 --locked) | python3 -c '
import json, os, shutil, sys
out = sys.argv[1]
for p in json.load(sys.stdin)["packages"]:
    if p["source"] is None:
        continue
    src = os.path.dirname(p["manifest_path"])
    files = [f for f in os.listdir(src) if f.upper().startswith(("LICEN", "COPYING", "NOTICE", "UNLICENSE"))]
    crate = p["name"] + "-" + p["version"]
    if not files:
        sys.exit("crate " + crate + " has no license file")
    dest = os.path.join(out, crate)
    os.makedirs(dest, exist_ok=True)
    for f in files:
        shutil.copy(os.path.join(src, f), dest)
' "$stage/licenses/crates"
echo "    $(find "$stage/licenses" -type f | wc -l) files"

say "Writing the release"
built=$(date -u +%Y-%m-%dT%H:%MZ)
host="$(nproc) cores, $(awk '/MemTotal/ { printf "%d", $2 / 1024 / 1024 }' /proc/meminfo) GiB"
cat > "$out/notes.md" <<EOF
A prebuilt \`rattle\` compiler for x86-64 Linux, so that \`demo/setup.sh --full\` can skip the bootstrap, which takes 4 to 6 hours and 32 GiB of memory.

| | |
|---|---|
| Sources | commit \`$commit\`, key \`$key\` (the git trees of \`rattle/\`, \`antt/\` and \`x86-model/\`) |
| Built | $built, by \`demo/setup.sh --full --from-source\`, on $host |
| SHA-256 of \`rattle\` | \`$sha\` |

**Using it.** On a checkout whose \`rattle/\`, \`antt/\` and \`x86-model/\` match this commit, \`demo/setup.sh --full\` downloads the archive, checks it against \`SHA256SUMS\` and installs it as \`rattle/build/rattle\`. A checkout of other sources won't pick it up. Running the compiler needs about 16 GiB of memory, for the first build's checks of the logic and standard library.

**What you trust.** Rattle's threat model already trusts the \`rattle\` executable, since no theorem covers the binary itself. A prebuilt one also trusts whoever built it and the machine it was built on. \`SHA256SUMS\` only shows that a download is whole. To avoid that trust, bootstrap the compiler yourself with \`demo/setup.sh --full --from-source\`, and compare the SHA-256 that \`bootstrap.sh\` prints with the one above. The bootstrap checks that its last two stages match byte for byte, but builds on different machines haven't been compared.

**Licenses.** The archive's \`licenses/\` folder has Rattle's and AnTT's licenses and notices, those of their third-party code, Rust's \`COPYRIGHT\` (which covers the standard library and musl), and those of the crates that AnTT uses.
EOF
{
  echo "rattle compiler, prebuilt"
  echo
  sed -e 's/\*\*//g' -e 's/`//g' "$out/notes.md"
} > "$stage/README.txt"

tar --sort=name --owner=0 --group=0 --numeric-owner --mtime="@$(git log -1 --format=%ct)" \
  -C "$out" -czf "$out/rattle-x86_64-linux.tar.gz" "$name"
(cd "$out" && sha256sum rattle-x86_64-linux.tar.gz "$name/rattle" > SHA256SUMS)
echo "    $out/rattle-x86_64-linux.tar.gz"
echo "    $out/SHA256SUMS"

if ! $publish; then
  say "Done. To publish it: demo/release.sh --publish"
  exit 0
fi

say "Publishing release $name"
command -v gh >/dev/null || die "Publishing needs the GitHub CLI, gh."
repo=${RATTLE_RELEASES_REPO:-$(git remote get-url origin | sed -nE 's#^(https://github\.com/|git@github\.com:)([^/]+/[^/]+)$#\2#p' | sed 's/\.git$//')}
[ -n "$repo" ] || die "origin is not on GitHub. Set RATTLE_RELEASES_REPO=owner/name."
git fetch --quiet origin
[ -n "$(git branch -r --contains "$commit")" ] || die "Push commit $commit to GitHub first, so that the release can point at it."
gh release create "$name" "$out/rattle-x86_64-linux.tar.gz" "$out/SHA256SUMS" \
  --repo "$repo" --target "$commit" --prerelease \
  --title "rattle compiler for sources $key" --notes-file "$out/notes.md"
say "Published. demo/setup.sh --full on a checkout of these sources will now download it."
