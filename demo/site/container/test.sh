#!/usr/bin/env bash
# Builds the checker's image and checks that it gives the right verdicts: an exercise as it
# starts is unfinished, a solution is solved, exercise 5 as it starts is refused, and a bad
# request is refused. Needs Docker, and the context from prepare.sh (build.sh makes it).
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

url = f"http://127.0.0.1:{os.environ['PORT']}/check"
ex = os.path.join(os.environ["ROOT"], "demo/exercises")

def check(exercise, source):
    req = urllib.request.Request(url, json.dumps({"exercise": exercise, "source": source}).encode(),
                                 {"content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)

read = lambda f: open(os.path.join(ex, f), encoding="utf-8").read()
cases = [
    ("E1 as it starts", "E1_Compute", read("src/E1_Compute.antt"), 200, "unfinished"),
    ("E4 solved", "E4_Induction", read("solutions/src/E4_Induction.antt"), 200, "solved"),
    ("E5 as it starts", "E5_FindTheBug", read("src/E5_FindTheBug.antt"), 200, "refused"),
    ("an unknown exercise", "../E1", "x", 400, None),
]
failed = False
for name, exercise, source, status, verdict in cases:
    got_status, body = check(exercise, source)
    ok = got_status == status and body.get("verdict") == verdict
    failed |= not ok
    print(f"{'ok ' if ok else 'BAD'} {name}: {got_status} {body.get('verdict') or body.get('error')}"
          + (f" ({body['ms']} ms)" if "ms" in body else ""))
    if not ok:
        print(body.get("output", ""))
sys.exit(1 if failed else 0)
PY
