#!/usr/bin/env bash
# Checks the rounds of Proof or Bust with the real AnTT. Run demo/setup.sh first.
#
#   demo/game/check.sh             every round
#   demo/game/check.sh --round ID  one round, with AnTT's output if it fails
#
# For each round in rounds.json it checks that: AnTT's verdict on the claim is the one listed
# (`holds`); every guess under `breaks` is judged right and every one under `safe` is judged
# wrong; AnTT prints a value for every input when it refuses the claim, and those values break
# it; and the "why" is at most two sentences.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
antt=$root/antt/target/release/antt
[[ -x $antt ]] || { echo "AnTT is not built yet: run demo/setup.sh" >&2; exit 2; }

only=
case ${1:-} in
  "") ;;
  --round) only=${2:?--round needs an id} ;;
  *) echo "usage: demo/game/check.sh [--round ID]" >&2; exit 2 ;;
esac

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

ANTT=$antt ROOT=$root HERE=$here WORK=$work ONLY=$only python3 - <<'PY'
import json, os, re, subprocess, sys

here, root, work, only = (os.environ[k] for k in ("HERE", "ROOT", "WORK", "ONLY"))
sys.path.insert(0, here)
import play

# A project like demo/game's, with the library's place written out in full.
os.makedirs(f"{work}/src")
with open(f"{work}/antt-project.json", "w") as f:
    json.dump({"name": "game", "mounts": {"std": f"{root}/antt/lib", "native": f"{root}/antt/lib/native"},
               "native-extensions": ["nat"]}, f)
with open(f"{work}/src/Lib.antt", "w") as f:
    f.write("pub mod Round\n")


def referee(rnd, guess):
    """AnTT's answer for a round and a guess, as play.judge gives it, and AnTT's output."""
    with open(f"{work}/src/Round.antt", "w", encoding="utf-8") as f:
        f.write(play.compose(rnd["source"], guess))
    p = subprocess.run([os.environ["ANTT"], "check", "src/Round.antt"], cwd=work, text=True,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    names = [i["name"] for i in rnd["inputs"]]
    try:
        return play.judge(p.stdout, p.returncode, names, guess is not None), p.stdout
    except ValueError as e:
        return {"error": str(e)}, p.stdout


def problems(rnd):
    n = len(rnd["inputs"])
    answer, out = referee(rnd, None)
    if "error" in answer:
        return [answer["error"]], out
    bad = []
    want = "proved" if rnd["holds"] else "broken"
    if answer["claim"] != want:
        bad.append(f"the claim is {answer['claim']}, but rounds.json says it is {want}")
    if rnd["holds"] and rnd["breaks"]:
        bad.append("a round that holds lists values that break it")
    if not rnd["holds"] and not rnd["breaks"]:
        bad.append("a round that breaks lists no values that break it")
    if not rnd["safe"]:
        bad.append("no `safe` values are listed")
    for kind, want in (("breaks", "right"), ("safe", "wrong")):
        for guess in rnd[kind]:
            if len(guess) != n:
                bad.append(f"{kind} {guess} does not have {n} number(s)")
                continue
            got = referee(rnd, guess)[0]
            if got.get("guess") != want:
                bad.append(f"{kind} {guess} is judged {got.get('guess') or got.get('error')}, not {want}")
    if answer["claim"] == "broken":
        # AnTT prints at most twelve values, so a long rule can push an input's value out, and
        # then the page could not show a full set of numbers that break the claim.
        own = [answer["values"][i["name"]] for i in rnd["inputs"]]
        missing = [i["name"] for i, value in zip(rnd["inputs"], own) if value is None]
        if missing:
            bad.append(f"AnTT prints no value for {', '.join(missing)}: check the names, or make the rule shorter")
        elif referee(rnd, own)[0].get("guess") != "right":
            bad.append(f"AnTT's own values {answer['values']} are not judged right")
    if len(re.findall(r"[.!?](?:\s|$)", rnd["why"])) > 2:
        bad.append("the `why` is longer than two sentences")
    return bad, out


rounds = play.load_rounds(here)
if only and only not in rounds:
    sys.exit(f"check.sh: no round called {only}")
failed = 0
for rid, rnd in rounds.items():
    if only and rid != only:
        continue
    bad, out = problems(rnd)
    verdict = "holds" if rnd["holds"] else "breaks"
    print(f"  {'ok ' if not bad else 'BAD'} {rid:14} {verdict}")
    for b in bad:
        print(f"        {b}")
    if bad and only:
        print(out)
    failed += bool(bad)
if not rounds:
    sys.exit("check.sh: rounds.json has no rounds")
sys.exit(1 if failed else 0)
PY
