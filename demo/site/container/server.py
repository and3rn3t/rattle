"""The AnTT checker behind the playground at /playground.

It runs in a container, with no network, as an unprivileged user. Each request names one
exercise (or Scratch) and sends its text. The server writes that text into a fresh copy of the
exercises' project, runs `antt check --allow-holes` on it with time and memory limits, and
answers with AnTT's output and a verdict:

  POST /check   {"exercise": "E1_Compute", "source": "..."}
             -> {"verdict": "solved" | "unfinished" | "refused" | "limit" | "error",
                 "admitted": N, "rejected": N, "holes": N, "output": "...", "ms": N}
  GET  /health  -> 200 once the server is up

The layout under /app copies the repository's, so the project files' relative mounts work:
/app/antt/lib, /app/demo/exercises, and /app/runs/<id> for each check.
"""

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP = "/app"
ANTT = f"{APP}/antt/bin/antt"
BASE_CACHE = f"{APP}/cache"  # warmed when the image was built; read-only
RUNS = f"{APP}/runs"
PROJECT = f"{APP}/demo/exercises/antt-project.json"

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


def check(exercise: str, source: str) -> dict:
    run = tempfile.mkdtemp(dir=RUNS)
    try:
        os.makedirs(f"{run}/src")
        shutil.copy(PROJECT, f"{run}/antt-project.json")
        with open(f"{run}/src/Lib.antt", "w") as f:
            f.write(f"pub mod {exercise}\n")
        with open(f"{run}/src/{exercise}.antt", "w") as f:
            f.write(source)
        link_cache(BASE_CACHE, f"{run}/cache")

        start = time.monotonic()
        try:
            proc = subprocess.run(
                [ANTT, "check", "--allow-holes", *ANTT_LIMITS, f"src/{exercise}.antt"],
                cwd=run,
                env={"ANTT_CACHE_DIR": f"{run}/cache", "PATH": "/usr/bin:/bin", "HOME": run},
                capture_output=True,
                text=True,
                errors="replace",
                timeout=TIME_LIMIT,
            )
        except subprocess.TimeoutExpired:
            return {"verdict": "limit", "output": f"The check took longer than {TIME_LIMIT} seconds and was stopped.",
                    "ms": TIME_LIMIT * 1000, "admitted": 0, "rejected": 0, "holes": 0}
        ms = round((time.monotonic() - start) * 1000)

        out = proc.stdout + proc.stderr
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

        if proc.returncode == 3:
            verdict = "limit"
        elif proc.returncode == 2 or not m:
            verdict = "error"
        elif rejected:
            verdict = "refused"
        elif holes:
            verdict = "unfinished"
        elif proc.returncode == 0:
            verdict = "solved"
        else:
            verdict = "refused"
        return {"verdict": verdict, "admitted": admitted, "rejected": rejected, "holes": holes,
                "output": shown, "ms": ms, "exit": proc.returncode}
    finally:
        shutil.rmtree(run, ignore_errors=True)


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
        if self.path != "/check":
            return self.reply(404, {"error": "not found"})
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_SOURCE * 2 + 1000:
            return self.reply(413, {"error": f"The file is too long: the limit is {MAX_SOURCE} bytes."})
        try:
            req = json.loads(self.rfile.read(length))
            exercise, source = req["exercise"], req["source"]
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "Send JSON with an exercise and a source."})
        if exercise not in EXERCISES:
            return self.reply(400, {"error": "Unknown exercise."})
        if not isinstance(source, str) or "\0" in source or len(source.encode()) > MAX_SOURCE:
            return self.reply(400, {"error": f"The file must be text of at most {MAX_SOURCE} bytes."})
        if not SLOTS.acquire(timeout=QUEUE_WAIT):
            return self.reply(503, {"error": "The checker is busy. Try again in a moment."})
        try:
            self.reply(200, check(exercise, source))
        except Exception as e:  # report it rather than drop the connection
            self.reply(500, {"error": f"The checker failed: {type(e).__name__}"})
        finally:
            SLOTS.release()

    def log_message(self, fmt, *args) -> None:
        print(f"{self.command} {self.path} {args[1] if len(args) > 1 else ''}", flush=True)


if __name__ == "__main__":
    os.makedirs(RUNS, exist_ok=True)
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
