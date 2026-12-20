#!/usr/bin/env bash
# Builds the checker's image and checks that it gives the right verdicts. For the playground:
# an exercise as it starts is unfinished, a solution is solved, exercise 5 as it starts is
# refused, and a bad request is refused, with a reason for one that is too long. For the game:
# rounds that hold and break, right and wrong guesses, and guesses that are not whole numbers
# from 0 to 1,000,000.
# Needs Docker, and the context from prepare.sh (build.sh makes it).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
port=${PORT:-18080}

docker build -q -t rattle-demo-checker "$here/context" >/dev/null
# About the size of the "basic" instance that the Worker starts.
id=$(docker run -d --rm --memory 1g --cpus 0.25 -p "127.0.0.1:$port:8080" rattle-demo-checker)
trap 'docker stop "$id" >/dev/null' EXIT

for _ in $(seq 50); do curl -sf "http://127.0.0.1:$port/health" >/dev/null && break; sleep 0.2; done

PORT=$port ROOT=$root python3 - <<'PY'
import json, os, sys, urllib.error, urllib.request

base = f"http://127.0.0.1:{os.environ['PORT']}"
ex = os.path.join(os.environ["ROOT"], "demo/exercises")

def post(path, body):
    req = urllib.request.Request(base + path, json.dumps(body).encode(), {"content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)

failed = False
def report(ok, name, status, body, shown):
    global failed
    failed |= not ok
    print(f"{'ok ' if ok else 'BAD'} {name}: {status} {shown}" + (f" ({body['ms']} ms)" if "ms" in body else ""))
    if not ok:
        print(json.dumps(body, ensure_ascii=False)[:2000])

# The playground: /check.
read = lambda f: open(os.path.join(ex, f), encoding="utf-8").read()
for name, exercise, source, want_status, verdict in [
    ("E1 as it starts", "E1_Compute", read("src/E1_Compute.antt"), 200, "unfinished"),
    ("E4 solved", "E4_Induction", read("solutions/src/E4_Induction.antt"), 200, "solved"),
    ("E5 as it starts", "E5_FindTheBug", read("src/E5_FindTheBug.antt"), 200, "refused"),
    ("an unknown exercise", "../E1", "x", 400, None),
]:
    status, body = post("/check", {"exercise": exercise, "source": source})
    report(status == want_status and body.get("verdict") == verdict, name, status, body,
           body.get("verdict") or body.get("error"))

# A request that is too long says what was too long.
for name, path, req, want in [
    ("a file that is far too long", "/check", {"exercise": "E1_Compute", "source": "x" * 50_000},
     "The file is too long: the limit is 20000 bytes."),
    ("a game request that is too long", "/play", {"round": "r01_xp", "guess": [0] * 2000}, "The request is too long."),
]:
    status, body = post(path, req)
    report(status == 413 and body.get("error") == want, name, status, body, body.get("error"))

# The game: /play. A round's answer, why and source come back; a quick answer matters here.
for name, req, want_status, want in [
    ("a round that holds", {"round": "r01_xp"}, 200, {"claim": "proved", "values": None, "guess": None}),
    ("a round that breaks", {"round": "r02_levelup"}, 200, {"claim": "broken", "values": {"xp": 100}, "guess": None}),
    ("a right guess", {"round": "r02_levelup", "guess": [100]}, 200, {"claim": "broken", "guess": "right"}),
    # A wrong guess at a claim that breaks keeps the answer back, until the player's last try.
    ("a wrong guess", {"round": "r02_levelup", "guess": [5]}, 200,
     {"claim": "broken", "guess": "wrong", "values": None, "why": None, "source": None}),
    ("a wrong last guess", {"round": "r02_levelup", "guess": [5], "final": True}, 200,
     {"claim": "broken", "guess": "wrong", "values": {"xp": 100}}),
    ("a guess at a round that holds", {"round": "r01_xp", "guess": [1, 2]}, 200, {"claim": "proved", "guess": "wrong"}),
    ("a three-number guess", {"round": "r10_boss", "guess": [6, 5, 2]}, 200, {"claim": "broken", "guess": "right"}),
    ("the largest number", {"round": "r02_levelup", "guess": [1000000], "final": True}, 200, {"guess": "wrong"}),
    ("a negative number", {"round": "r02_levelup", "guess": [-1]}, 400, {}),
    ("a decimal", {"round": "r02_levelup", "guess": [1.5]}, 400, {}),
    ("a number too large", {"round": "r02_levelup", "guess": [1000001]}, 400, {}),
    ("true as a number", {"round": "r02_levelup", "guess": [True]}, 400, {}),
    ("a number as text", {"round": "r02_levelup", "guess": ["100"]}, 400, {}),
    ("too many numbers", {"round": "r02_levelup", "guess": [1, 2]}, 400, {}),
    ("a guess that is no list", {"round": "r02_levelup", "guess": 100}, 400, {}),
    ("an unknown round", {"round": "nope"}, 400, {}),
    ("a round that is no text", {"round": ["r01_xp"]}, 400, {}),
    ("no round", {}, 400, {}),
    ("a final that is no true or false", {"round": "r01_xp", "final": "yes"}, 400, {}),
]:
    status, body = post("/play", req)
    ok = status == want_status and all(body.get(k) == v for k, v in want.items())
    if want_status == 200:
        ok = ok and body.get("ms", 9999) < 2000
        if "why" not in want:
            ok = ok and bool(body.get("why")) and "claim :" in (body.get("source") or "")
    else:
        ok = ok and bool(body.get("error"))
    report(ok, name, status, body, body.get("guess") or body.get("claim") or body.get("error"))
sys.exit(1 if failed else 0)
PY
