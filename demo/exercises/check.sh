#!/usr/bin/env bash
# Checks the AnTT exercises. Run demo/setup.sh first.
#
#   demo/exercises/check.sh              which exercises are solved
#   demo/exercises/check.sh N            exercise N in full: its goals and errors
#   demo/exercises/check.sh --self-test  for CI: the solutions are accepted, the exercises
#                                        start as intended, and both state the same claims

set -uo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
antt=$root/antt/target/release/antt
# AnTT names files as it was given them, so work from the root with short paths.
cd "$root" || exit 2
here=demo/exercises
[ -x "$antt" ] || { echo "AnTT is not built yet: run demo/setup.sh" >&2; exit 2; }

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
exercises() { ls "$here"/src/E[0-9]_*.antt; }
# The number of an exercise from its path, such as 3 for src/E3_Branches.antt.
number() { basename "$1" | sed 's/^E\([0-9]*\)_.*/\1/'; }
title() { basename "$1" .antt | sed 's/^E[0-9]*_//; s/\([a-z]\)\([A-Z]\)/\1 \2/g'; }
# Reads "N rejected" or "N with holes" from AnTT's summary line for one file.
count() { grep -E "^[^ ]*$(basename "$2"): " <<<"$3" | grep -oE "[0-9]+ $1" | grep -oE '^[0-9]+' || echo 0; }

# Prints one line for an exercise: solved, holes left, or refused.
status() {
  local file=$1 out code rejected holes
  out=$("$antt" check "$file" 2>&1); code=$?
  rejected=$(count rejected "$file" "$out")
  holes=$(count 'with holes' "$file" "$out")
  printf '  %s. %-16s ' "$(number "$file")" "$(title "$file")"
  if [ $code -eq 0 ]; then
    printf '\033[32m✔ solved\033[0m\n'; return 0
  elif [ $code -eq 1 ] && [ "$rejected" = 0 ] && [ "$holes" != 0 ]; then
    printf '\033[33m… %s unfinished\033[0m\n' "$holes"
  elif [ $code -eq 1 ]; then
    # shellcheck disable=SC2016 # the backticks are AnTT's, not the shell's
    printf '\033[31m✘ refused:\033[0m %s\n' "$(grep -m1 -oE '[A-Za-z]+: in `[^`]*`' <<<"$out")"
  else
    printf '\033[31m✘ not checked (antt exit status %s)\033[0m\n' "$code"
  fi
  return 1
}

summary() {
  local solved=0 total=0
  bold "AnTT exercises (demo/exercises/src)"
  for f in $(exercises); do
    total=$((total + 1))
    status "$f" && solved=$((solved + 1))
  done
  echo
  if [ $solved -eq $total ]; then
    bold "All $total solved. demo/exercises/README.md has ideas for what to prove next."
  else
    echo "$solved of $total solved. For the goals and errors of one: demo/exercises/check.sh N"
  fi
}

detail() {
  local file
  file=$(ls "$here"/src/E"$1"_*.antt 2>/dev/null) || { echo "No exercise $1." >&2; exit 2; }
  bold "Exercise $1: $(title "$file")"
  echo
  # --allow-holes prints the goal of every hole, and the errors of what is refused.
  # The lines about the project and the cache say nothing about the exercise.
  "$antt" check --allow-holes "$file" 2>&1 | grep -v -e '^demo/exercises/antt-project.json' -e "^[^ ]*$(basename "$file"): [0-9]"
  echo
  status "$file"
}

# For CI. Every line that declares something public must read the same in an exercise
# and its solution, so a learner proves exactly what the solution proves.
self_test() {
  local failed=0 sol out
  export ANTT_CACHE_DIR; ANTT_CACHE_DIR=$(mktemp -d)
  trap 'rm -rf "$ANTT_CACHE_DIR"' EXIT

  bold "The solutions are accepted"
  if "$antt" check "$here/solutions/src"; then echo "  ok"; else failed=1; fi

  bold "The exercises start as intended"
  for f in $(exercises); do
    out=$("$antt" check --allow-holes "$f" 2>&1)
    sol=$here/solutions/src/$(basename "$f")
    if [ "$(number "$f")" = 5 ]; then
      # Exercise 5 has a bug to find: its one theorem must be refused with values.
      # shellcheck disable=SC2016 # the backticks are AnTT's, not the shell's
      if grep -q 'NoProofFound: in `pay_tomas_keeps_total`' <<<"$out"; then
        echo "  ok   $(basename "$f"): refused, as it should be"
      else
        echo "$out"; echo "  FAIL $(basename "$f"): not refused as expected"; failed=1
      fi
    elif [ "$(count rejected "$f" "$out")" = 0 ] && [ "$(count 'with holes' "$f" "$out")" != 0 ]; then
      echo "  ok   $(basename "$f"): $(count 'with holes' "$f" "$out") declarations with holes, nothing refused"
    else
      echo "$out"; echo "  FAIL $(basename "$f"): expected holes and no refusal"; failed=1
    fi
    if ! diff <(grep -E '^ *(abbrev )?pub ' "$f") <(grep -E '^ *(abbrev )?pub ' "$sol") >/dev/null; then
      echo "  FAIL $(basename "$f"): its declarations differ from the solution's:"
      diff <(grep -E '^ *(abbrev )?pub ' "$f") <(grep -E '^ *(abbrev )?pub ' "$sol") | sed 's/^/       /'
      failed=1
    fi
  done
  if diff "$here/src/Lib.antt" "$here/solutions/src/Lib.antt" >/dev/null; then :; else
    echo "  FAIL src/Lib.antt and solutions/src/Lib.antt differ"; failed=1
  fi

  if [ $failed -eq 0 ]; then bold "Self-test passed."; else bold "Self-test FAILED."; fi
  return $failed
}

case "${1:-}" in
  '') summary ;;
  --self-test) self_test ;;
  [0-9]*) detail "$1" ;;
  *) sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
