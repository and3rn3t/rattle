"""The AnTT checker behind the website's playground (/playground) and game (/game).

It runs in a container, with no network, as an unprivileged user. Each request is checked in a
fresh copy of a project, by `antt check` with time and memory limits.

The playground names one exercise (or Scratch) and sends its text:

  POST /check   {"exercise": "E1_Compute", "source": "..."}
             -> {"verdict": "solved" | "unfinished" | "refused" | "limit" | "error",
                 "admitted": N, "rejected": N, "holes": N, "output": "...", "ms": N}

The game names one of its rounds (demo/game) and may send a guess, one number for each of the
round's inputs. It never sends AnTT text:

  POST /play    {"round": "r02_levelup", "guess": [100], "final": false}
             -> {"claim": "proved" | "broken", "guess": "right" | "wrong" | null,
                 "values": {"xp": 100} | null, "why": "...", "source": "...", "ms": N}

`values` are numbers that break the claim, as AnTT printed them. A wrong guess at a claim that
breaks gets `values`, `why` and `source` as null unless `final` is true, so that a player with
tries left is told nothing more than "not with those numbers".

  GET  /health  -> 200 once the server is up

The layout under /app copies the repository's, so the project files' relative mounts work:
/app/antt/lib, /app/demo/exercises, /app/demo/game, and /app/runs/<id> for each check.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP = "/app"
ANTT = f"{APP}/antt/bin/antt"
BASE_CACHE = f"{APP}/cache"  # warmed when the image was built; read-only
RUNS = f"{APP}/runs"
PROJECT = f"{APP}/demo/exercises/antt-project.json"
GAME = f"{APP}/demo/game"

sys.path.insert(0, GAME)
import play  # noqa: E402  (demo/game/play.py: how a round is put to AnTT and its answer read)

ROUNDS = play.load_rounds(GAME)
MAX_GUESS = 1_000_000

EXERCISES = {"E1_Compute", "E2_Arithmetic", "E3_Branches", "E4_Induction", "E5_FindTheBug", "Scratch"}
MAX_SOURCE = 20_000  # bytes
MAX_OUTPUT = 60_000  # characters
TIME_LIMIT = 20  # seconds of wall time for one check
# AnTT's own limit on the whole run's memory: it ends a check with a clear message (exit
# status 3). Not --memory-limit or --step-limit: those make AnTT check the whole standard
# library again instead of trusting the cache, which takes 25 times as long.
ANTT_LIMITS = ["--process-memory", "640MiB"]

# At most two checks at once; the rest wait their turn, briefly.
SLOTS = threading.BoundedSemaphore(2)
QUEUE_WAIT = 15  # seconds

SUMMARY = re.compile(r"(\d+) declaration\(s\) admitted, (\d+) rejected, (\d+) with holes")


def link_cache(src: str, dst: str) -> None:
    """Makes a check's own cache from the warm one, quickly: folders are made afresh, and
    files are links to the warm ones, which are owned by root and read-only, so a check can
    add to its cache but never change them. AnTT updates `judged` in place, so each check
    gets a copy of that one (about 100 KB)."""
    os.mkdir(dst)
    for entry in os.scandir(src):
        if entry.is_dir():
            link_cache(entry.path, f"{dst}/{entry.name}")
        elif entry.name == "judged":
            shutil.copyfile(entry.path, f"{dst}/{entry.name}")
        else:
            os.symlink(entry.path, f"{dst}/{entry.name}")


def run_antt(project: str, module: str, source: str, cache: str | None = None) -> tuple[int, str, int]:
    """Checks `source` as the module `module` of a fresh copy of the project at `project`.

    Returns AnTT's exit status, its output, and the time it took in milliseconds. Raises
    TimeoutError after TIME_LIMIT seconds. The check gets its own copy of the warm cache,
    unless `cache` names one to use and add to.
    """
    run = tempfile.mkdtemp(dir=RUNS if cache is None else None)
    try:
        os.makedirs(f"{run}/src")
        shutil.copy(project, f"{run}/antt-project.json")
        with open(f"{run}/src/Lib.antt", "w") as f:
            f.write(f"pub mod {module}\n")
        with open(f"{run}/src/{module}.antt", "w", encoding="utf-8") as f:
            f.write(source)
        if cache is None:
            cache = f"{run}/cache"
            link_cache(BASE_CACHE, cache)

        start = time.monotonic()
        try:
            proc = subprocess.run(
                [ANTT, "check", "--allow-holes", *ANTT_LIMITS, f"src/{module}.antt"],
                cwd=run,
                env={"ANTT_CACHE_DIR": cache, "PATH": "/usr/bin:/bin", "HOME": run},
                capture_output=True,
                text=True,
                errors="replace",
                timeout=TIME_LIMIT,
            )
        except subprocess.TimeoutExpired:
            raise TimeoutError from None
        return proc.returncode, proc.stdout + proc.stderr, round((time.monotonic() - start) * 1000)
    finally:
        shutil.rmtree(run, ignore_errors=True)


def check(exercise: str, source: str) -> dict:
    """The playground: AnTT's verdict on an exercise's text."""
    try:
        code, out, ms = run_antt(PROJECT, exercise, source)
    except TimeoutError:
        return {"verdict": "limit", "output": f"The check took longer than {TIME_LIMIT} seconds and was stopped.",
                "ms": TIME_LIMIT * 1000, "admitted": 0, "rejected": 0, "holes": 0}

    m = None
    for line in out.splitlines():
        if line.startswith(f"src/{exercise}.antt: "):
            m = SUMMARY.search(line) or m
    admitted, rejected, holes = (int(g) for g in m.groups()) if m else (0, 0, 0)
    # The lines about the project and the cache say nothing about the exercise (as check.sh).
    shown = "\n".join(
        line for line in out.splitlines()
        if not line.startswith("antt-project.json") and not (m and line.startswith(f"src/{exercise}.antt: ") and SUMMARY.search(line))
    ).strip()
    if len(shown) > MAX_OUTPUT:
        shown = shown[:MAX_OUTPUT] + "\n… (cut)"

    if code == 3:
        verdict = "limit"
    elif code == 2 or not m:
        verdict = "error"
    elif rejected:
        verdict = "refused"
    elif holes:
        verdict = "unfinished"
    elif code == 0:
        verdict = "solved"
    else:
        verdict = "refused"
    return {"verdict": verdict, "admitted": admitted, "rejected": rejected, "holes": holes,
            "output": shown, "ms": ms, "exit": code}


def play_round(rnd: dict, guess: list[int] | None, final: bool) -> dict:
    """The game: AnTT's answer on a round's claim, and on a guess at numbers that break it."""
    code, out, ms = run_antt(f"{GAME}/antt-project.json", "Round", play.compose(rnd["source"], guess))
    answer = play.judge(out, code, [i["name"] for i in rnd["inputs"]], guess is not None)
    if answer["claim"] == "broken" and answer["guess"] == "wrong" and not final:
        return {**answer, "values": None, "why": None, "source": None, "ms": ms}
    return {**answer, "why": rnd["why"], "source": rnd["source"], "ms": ms}


def warm() -> None:
    """Checks every round once into the warm cache, when the image is built, so that the
    modules they use are in it."""
    for rnd in ROUNDS.values():
        run_antt(f"{GAME}/antt-project.json", "Round", rnd["source"], cache=BASE_CACHE)


class Handler(BaseHTTPRequestHandler):
    server_version = "antt-checker"

    def reply(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        if self.path == "/health":
            self.reply(200, {"ok": True})
        else:
            self.reply(404, {"error": "not found"})

    def do_POST(self) -> None:
        # For each route: the most bytes a request may have, what to say about a longer one,
        # and what reads it.
        routes = {
            "/check": (MAX_SOURCE * 2 + 1000, f"The file is too long: the limit is {MAX_SOURCE} bytes.",
                       self.check_request),
            "/play": (2000, "The request is too long.", self.play_request),
        }
        if self.path not in routes:
            return self.reply(404, {"error": "not found"})
        limit, too_long, parse = routes[self.path]
        length = int(self.headers.get("Content-Length") or 0)
        if length > limit:
            return self.reply(413, {"error": too_long})
        try:
            req = json.loads(self.rfile.read(length))
            if not isinstance(req, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, {"error": "Send JSON."})
        job = parse(req)
        if isinstance(job, str):
            return self.reply(400, {"error": job})
        if not SLOTS.acquire(timeout=QUEUE_WAIT):
            return self.reply(503, {"error": "The checker is busy. Try again in a moment."})
        try:
            self.reply(200, job())
        except Exception as e:  # report it rather than drop the connection
            print(f"failed: {e!r}", flush=True)
            self.reply(500, {"error": f"The checker failed: {type(e).__name__}"})
        finally:
            SLOTS.release()

    # Each of these reads a request and returns the work to do, or a message about what is
    # wrong with the request.

    def check_request(self, req: dict):
        exercise, source = req.get("exercise"), req.get("source")
        if not isinstance(exercise, str) or exercise not in EXERCISES:
            return "Unknown exercise."
        if not isinstance(source, str) or "\0" in source or len(source.encode()) > MAX_SOURCE:
            return f"The file must be text of at most {MAX_SOURCE} bytes."
        return lambda: check(exercise, source)

    def play_request(self, req: dict):
        rnd = ROUNDS.get(req["round"]) if isinstance(req.get("round"), str) else None
        if rnd is None:
            return "Unknown round."
        guess, final = req.get("guess"), req.get("final", False)
        if not isinstance(final, bool):
            return "`final` is true or false."
        if guess is not None:
            # `type(n) is int` keeps out true and false, which Python counts as numbers.
            if not isinstance(guess, list) or len(guess) != len(rnd["inputs"]):
                return f"A guess for this round is {len(rnd['inputs'])} number(s)."
            if not all(type(n) is int and 0 <= n <= MAX_GUESS for n in guess):
                return f"Each number is a whole number from 0 to {MAX_GUESS:,}."
        return lambda: play_round(rnd, guess, final)

    def log_message(self, fmt, *args) -> None:
        print(f"{self.command} {self.path} {args[1] if len(args) > 1 else ''}", flush=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["--warm"]:
        warm()
    else:
        os.makedirs(RUNS, exist_ok=True)
        ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
