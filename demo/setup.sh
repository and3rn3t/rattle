#!/usr/bin/env bash
# Sets up this checkout to try Rattle.
#
#   demo/setup.sh                      AnTT, the proof checker: about 15 minutes and 9 GiB of memory.
#   demo/setup.sh --full               AnTT and the rattle compiler. It downloads a prebuilt compiler
#                                      if one was published for exactly these sources (demo/release.sh),
#                                      and otherwise bootstraps it: 4 to 6 hours on 12 cores, 32 GiB.
#   demo/setup.sh --full --from-source Always bootstraps the compiler.
#
# All are safe to run again. Nothing is installed outside this checkout except rustup's
# toolchain and, with --full, Bazelisk in ~/.local/bin.
#
# A prebuilt compiler comes from the GitHub releases of the repository that `origin` names, or of
# RATTLE_RELEASES_REPO (owner/name). RATTLE_RELEASES_URL replaces the whole download address.

set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
full=false
from_source=false
for arg in "$@"; do
  case "$arg" in
    --full) full=true ;;
    --from-source) full=true; from_source=true ;;
    *) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
  esac
done

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33mwarning:\033[0m %s\n' "$*" >&2; }
die() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

say "Checking this machine"
[ "$(uname -s)" = Linux ] && [ "$(uname -m)" = x86_64 ] || die "Rattle supports only x86-64 Linux."
grep -qw avx2 /proc/cpuinfo || die "Rattle needs a CPU with AVX2."
command -v gcc >/dev/null || die "Install gcc first (for example: apt-get install -y build-essential)."
mem_gib=$(awk '/MemTotal/ { printf "%d", $2 / 1024 / 1024 }' /proc/meminfo)
cores=$(nproc)
echo "    $cores cores, $mem_gib GiB of memory"
[ "$mem_gib" -ge 8 ] || warn "Building AnTT needs about 9 GiB of memory."

if ! command -v rustup >/dev/null; then
  say "Installing rustup"
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none
  # shellcheck disable=SC1091
  source "$HOME/.cargo/env"
fi

say "Building AnTT (the toolchain pinned in antt/rust-toolchain.toml is fetched first)"
if [ -x "$root/antt/target/release/antt" ]; then
  echo "    already built: antt/target/release/antt"
else
  (cd "$root/antt" && cargo build --release -p antt -p antt-core)
fi
"$root/antt/target/release/antt" --version 2>/dev/null || true

if ! $full; then
  say "Done. Run demo/tour.sh to see proofs checked."
  echo "    For the compiler too, run demo/setup.sh --full."
  exit 0
fi

# The repository whose releases may hold a prebuilt compiler, as owner/name.
release_repo() {
  if [ -n "${RATTLE_RELEASES_REPO:-}" ]; then echo "$RATTLE_RELEASES_REPO"; return; fi
  git -C "$root" remote get-url origin 2>/dev/null \
    | sed -nE 's#^(https://github\.com/|git@github\.com:)([^/]+/[^/]+)$#\2#p' | sed 's/\.git$//'
}

# Downloads the compiler published for these exact sources, if there is one, and checks it.
fetch_prebuilt() {
  local key base url tmp
  key=$("$root/demo/source-key.sh") || return 1
  if [ -n "${RATTLE_RELEASES_URL:-}" ]; then
    base=$RATTLE_RELEASES_URL
  else
    local repo; repo=$(release_repo)
    [ -n "$repo" ] || { echo "    origin is not on GitHub; set RATTLE_RELEASES_REPO=owner/name to use its releases"; return 1; }
    base=https://github.com/$repo/releases/download
  fi
  url=$base/rattle-$key
  echo "    looking for a compiler built from these sources (key $key)"
  tmp=$(mktemp -d)
  if ! curl -fsL -o "$tmp/rattle-x86_64-linux.tar.gz" "$url/rattle-x86_64-linux.tar.gz" \
      || ! curl -fsL -o "$tmp/SHA256SUMS" "$url/SHA256SUMS"; then
    echo "    none is published at $url"
    rm -rf "$tmp"; return 1
  fi
  # The checksums come from the same release, so they show that the download is whole, not who built it.
  (cd "$tmp" && grep -E " (rattle-x86_64-linux\.tar\.gz|rattle-$key/rattle)$" SHA256SUMS > expected \
    && [ "$(wc -l < expected)" -eq 2 ] && tar -xzf rattle-x86_64-linux.tar.gz && sha256sum --check --quiet expected) \
    || { rm -rf "$tmp"; die "The download from $url does not match its SHA256SUMS."; }
  mkdir -p "$root/rattle/build"
  install -m 755 "$tmp/rattle-$key/rattle" "$root/rattle/build/rattle"
  printf 'prebuilt %s %s\n' "$key" "$url" > "$root/rattle/build/rattle.source"
  echo "    installed rattle/build/rattle from $url"
  echo "    SHA-256 $(sha256sum "$root/rattle/build/rattle" | cut -d' ' -f1)"
  echo "    It is trusted like a compiler you built, and also trusts whoever built it: see its release notes."
  rm -rf "$tmp"
}

say "Getting the rattle compiler"
if [ -x "$root/rattle/build/rattle" ]; then
  echo "    already there: rattle/build/rattle ($(cut -d' ' -f1 "$root/rattle/build/rattle.source" 2>/dev/null || echo 'origin unknown'))"
elif ! $from_source && fetch_prebuilt; then
  :
else
  echo "    bootstrapping it from source"
  [ "$mem_gib" -ge 30 ] || die "The bootstrap needs 32 GiB of memory; this machine has $mem_gib GiB."
  [ "$cores" -ge 8 ] || warn "With $cores cores the bootstrap will take well over 6 hours."
  key=$("$root/demo/source-key.sh" 2>/dev/null) || key=uncommitted
  (cd "$root/antt" && rustup target add x86_64-unknown-linux-musl)
  say "Bootstrapping the compiler. A healthy run can be silent for an hour."
  (cd "$root/rattle" && time ./bootstrap.sh)
  # Records which sources it was built from, for demo/release.sh.
  printf 'bootstrap %s\n' "$key" > "$root/rattle/build/rattle.source"
fi

if ! command -v bazel >/dev/null; then
  say "Installing Bazelisk as ~/.local/bin/bazel"
  mkdir -p "$HOME/.local/bin"
  curl -fsSL -o "$HOME/.local/bin/bazel" \
    https://github.com/bazelbuild/bazelisk/releases/latest/download/bazelisk-linux-amd64
  chmod +x "$HOME/.local/bin/bazel"
  export PATH="$HOME/.local/bin:$PATH"
fi

[ "$mem_gib" -ge 15 ] || warn "Checking the logic and standard library, on the first build with the compiler, needs about 16 GiB of memory."
say "Done. Run demo/tour.sh for the whole tour."
