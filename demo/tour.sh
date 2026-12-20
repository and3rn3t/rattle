#!/usr/bin/env bash
# A guided tour of Rattle and AnTT. Run demo/setup.sh first.
#
# Part 1 needs only AnTT. Part 2 needs the compiler (demo/setup.sh --full) and Bazel.

set -uo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
antt=$root/antt/target/release/antt
export PATH="$HOME/.local/bin:$PATH"

title() { printf '\n\033[1;36m━━ %s\033[0m\n' "$*"; }
say() { printf '\033[1m%s\033[0m\n' "$*"; }
run() { printf '\033[2m$ %s\033[0m\n' "$*"; "$@"; }
pause() { [ -t 0 ] && [ -z "${NO_PAUSE:-}" ] && read -rp $'\033[2m(enter to go on)\033[0m '; true; }

[ -x "$antt" ] || { echo "AnTT is not built yet: run demo/setup.sh" >&2; exit 1; }

title "Part 1: proofs, checked by AnTT"
say "demo/ledger/src/Ledger.antt specifies the bank example program and proves that"
say "no history of payments, of any length, creates or destroys money."
pause
# A fresh cache, so that every proof is really checked rather than looked up.
ANTT_CACHE_DIR=$(mktemp -d)
export ANTT_CACHE_DIR
start=$(date +%s%N)
if run "$antt" check "$root/demo/ledger/src"; then
  ms=$(( ($(date +%s%N) - start) / 1000000 ))
  say "✔ Accepted in ${ms} ms: every theorem in the file holds for every input."
else
  say "✘ Refused. That is not expected here: please report it."
  exit 1
fi
pause

say ""
say "demo/ledger-broken has the classic bug: it skips the funds check. The same claim"
say "is now false, and AnTT must refuse it. It prints values that break it."
pause
if run "$antt" check "$root/demo/ledger-broken/src"; then
  say "✘ Accepted. That is not expected: the claim is false."
  exit 1
else
  say "✔ Refused, as it should be. A test suite passes this bug unless a test happens to overdraw."
fi
rm -rf "$ANTT_CACHE_DIR"
say ""
say "To write proofs yourself, try the exercises: demo/exercises/check.sh"
say "demo/READING_OUTPUT.md explains what AnTT's messages mean."

title "Part 2: Rattle programs, verified and run"
if [ ! -x "$root/rattle/build/rattle" ] || ! command -v bazel >/dev/null; then
  say "Skipped: the compiler is not set up. Run"
  say "    demo/setup.sh --full"
  say "and then this tour again. It downloads a prebuilt compiler if one was published for these sources,"
  say "which needs 16 GiB of memory to run, and otherwise bootstraps one, which needs 32 GiB and hours."
  say "Meanwhile, read these programs, which the build verifies:"
  cat <<'LIST'
    rattle/tests/first_programs/bank/src/main.rt        ordinary Rust, proved memory safe with no proof written
    rattle/tests/first_programs/word_frequency/src/main.rt
    rattle/tests/programs/separate/a/src/lib.rt         a contract (`ensures`) and its three-line proof
    rattle/tests/programs/cat/src/main.rt               a contract about IO: the output is exactly the input
    rattle/tests/programs/counter/src/main.rt           threads and a lock
    rattle/examples/zlib/README.md                      a verified port of zlib
LIST
  exit 0
fi

cd "$root/rattle" || exit 1
say "Each build below also verifies the program. A build that prints nothing about proofs passed them."
pause
say ""
say "1. Ordinary Rust, in the Rust dialect, proved free of undefined behavior with no proof written:"
run bazel test //tests/first_programs/bank:bank_test //tests/first_programs/word_frequency:word_frequency_test
pause
say ""
say "2. A program whose contract says that its output is exactly its input, for any input:"
echo "hello from a verified cat" | run bazel run //tests/programs/cat
pause
say ""
say "3. A function with a contract, and a handwritten proof of it:"
run sed -n '/pub fn max/,/^}/p' tests/programs/separate/a/src/lib.rt
run bazel build //tests/programs/separate/a
say ""
say "Tour over. Next: rattle/docs/GUIDE.md, the exercises in demo/exercises, and demo/README.md for things to try."
