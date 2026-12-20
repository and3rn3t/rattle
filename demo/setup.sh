#!/usr/bin/env bash
# Sets up this checkout to try Rattle.
#
#   demo/setup.sh          AnTT, the proof checker: about 15 minutes and 9 GiB of memory.
#   demo/setup.sh --full   AnTT and the rattle compiler: 4 to 6 hours on 12 cores, 32 GiB of memory.
#
# Both are safe to run again. Nothing is installed outside this checkout except rustup's
# toolchain and, with --full, Bazelisk in ~/.local/bin.

set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
full=false
[ "${1:-}" = --full ] && full=true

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
  if [ "$mem_gib" -ge 30 ]; then
    echo "    This machine is big enough for the compiler too: demo/setup.sh --full"
  fi
  exit 0
fi

say "Preparing to build the rattle compiler"
[ "$mem_gib" -ge 30 ] || die "The bootstrap needs 32 GiB of memory; this machine has $mem_gib GiB."
[ "$cores" -ge 8 ] || warn "With $cores cores the bootstrap will take well over 6 hours."

if ! command -v bazel >/dev/null; then
  say "Installing Bazelisk as ~/.local/bin/bazel"
  mkdir -p "$HOME/.local/bin"
  curl -fsSL -o "$HOME/.local/bin/bazel" \
    https://github.com/bazelbuild/bazelisk/releases/latest/download/bazelisk-linux-amd64
  chmod +x "$HOME/.local/bin/bazel"
  export PATH="$HOME/.local/bin:$PATH"
fi

(cd "$root/antt" && rustup target add x86_64-unknown-linux-musl)

if [ -x "$root/rattle/build/rattle" ]; then
  say "The compiler is already built: rattle/build/rattle"
else
  say "Bootstrapping the compiler. A healthy run can be silent for an hour."
  (cd "$root/rattle" && time ./bootstrap.sh)
fi

say "Done. Run demo/tour.sh for the whole tour."
