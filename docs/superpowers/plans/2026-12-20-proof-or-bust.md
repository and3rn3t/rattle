# Proof or Bust Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a ten-round puzzle game at `/game` on the demo website, where the player bets whether a claim about a game rule always holds, tries to break it with numbers, and the real AnTT referees.

**Architecture:** Each round is one AnTT file with a test `ok` and a theorem `claim`. A small Python module turns a round and an optional guess into the file to check and reads AnTT's answer; the rounds' own check script and the checker container both use it. The container gets a `/play` route, the Worker passes `/api/play` to it, and a new static page plays the game with no answers in its own data.

**Tech Stack:** AnTT (rounds), Python 3 standard library (`play.py`, `server.py`), TypeScript Worker, plain browser JavaScript as ES modules, `node:test`, the existing `build.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-20-proof-or-bust-design.md`

## Global Constraints

- Read `skills/antt/SKILL.md` before writing any `.antt` file (repository rule).
- Every verdict a player sees comes from AnTT at that moment. The page's data must not contain a round's answer, its "why", or its AnTT source; those arrive only in `/api/play`'s reply.
- No AnTT syntax is needed to play. All player-facing text is written for a teenager; a "why" is at most two sentences.
- Guess numbers are whole, from 0 to 1,000,000.
- Scoring: holds and bet "always true": 100. Breaks and broke it on try 1, 2, 3: 200, 150, 125. Breaks, bet "break it", three misses: 100. Wrong bet: 0. A right bet that is the third or later in a row adds 25.
- Nothing is stored on the server. Best score: `localStorage`.
- Works on a phone (390 px wide) and with a keyboard alone.
- Site conventions: pages are Markdown under `demo/site/pages/` rendered by `build.mjs`; a link to a missing file stops the build; commit messages and PR text carry no model names.

## Review Focus

1. **A guess field that is empty, negative, a decimal, text, or above 1,000,000.** The page shows a message beside the field and sends nothing; the server answers 400 if it is sent anyway. (Tasks 2 and 4.)
2. **The checker is slow to start, rate-limited, or down in the middle of a game.** The round is not scored, the message says to try again, and the same round can be retried with the score and streak unchanged. (Task 4.)
3. **A second click on "Check it" while the first is running.** One request, one score. (Task 4.)
4. **A reload in the middle of a game.** The player comes back to the same round with the same score. (Task 4.)
5. **AnTT's breaking values leave out an input that doesn't matter.** The page shows "any number" for it, never a blank or `undefined`. (Tasks 1 and 4.)

---

### Task 1: The rounds and their referee

**Files:**
- Create: `demo/game/antt-project.json` (name `game`, same mounts as `demo/exercises/antt-project.json`)
- Create: `demo/game/play.py`
- Create: `demo/game/rounds.json`, `demo/game/rounds/<id>.antt` (ten files)
- Create: `demo/game/check.sh`, `demo/game/test_play.py`

**Interfaces:**
- Produces, in `play.py`:
  - `compose(source: str, guess: list[int] | None) -> str`: the round's text, plus, for a guess, the lines `guess : ok 6 5 ≡ false` and `guess = refl`.
  - `judge(output: str, exit_code: int, inputs: list[str], has_guess: bool) -> dict`: `{"claim": "proved" | "broken", "values": {name: int | None} | None, "guess": "right" | "wrong" | None}`. `values` is set only when the claim is broken; an input AnTT did not print is `None`. Raises `ValueError` if the output is neither a clean accept nor refusals of `claim` and `guess` alone (a `Parse` error, exit status 2 or 3, an error in another declaration).
  - `load_rounds(folder: str) -> dict[str, dict]`: `rounds.json` by id, each with its `source` read from `rounds/<id>.antt`.
- Produces, in `rounds.json`: a list in playing order of `{id, title, story, code, claim, inputs: [{name, label}], holds, breaks, safe, why}`. `breaks` is a list of guesses that break the claim (empty when `holds`); `safe` is a list of guesses that don't.
- Every round file: declarations are `abbrev`, so nothing needs an `unfolding` line; it defines `ok : ℕ → … → Bool` with one argument per entry of `inputs`, in that order, and `claim : (inputs) → ok inputs ≡ true` with the body `grind`; its `use` lines include `refl`, `false`, `true` and `≡`.

The ten rounds, in order:

| id | Rule | Claim | Verdict |
|---|---|---|---|
| `r01_xp` | `gain(xp, bonus)` = xp + bonus | Gaining XP never lowers your XP. | holds |
| `r02_levelup` | level 2 if 100 < xp, else level 1 | With 100 XP or more, you are level 2. | breaks at xp = 100 |
| `r03_heal` | take `damage`, then heal `damage` | You end with the health you started with. | breaks when damage > health |
| `r04_highscore` | `best(a, b)` = b if a ≤ b, else a | The best score is never lower than either score. | holds |
| `r05_loot` | each of two players gets loot / 2 | The two shares add up to all the loot. | breaks when loot is odd |
| `r06_coupon` | pay price − coupon | A coupon never makes an item cost more. | holds |
| `r07_potion` | health + 20 if that fits under max, else max | Drinking a potion never lowers your health. | breaks when health > max |
| `r08_trade` | give `amount` if amount ≤ mine, else nothing moves | The two players' coins add up to the same total. | holds |
| `r09_speed` | `clamp(slowest, fastest, speed)` | The result is between slowest and fastest. | breaks when slowest > fastest |
| `r10_boss` | give `amount` if amount ≤ mine + 1, else nothing moves | The two players' coins add up to the same total. | breaks at amount = mine + 1 |

If `grind` cannot decide a round as written (round 5's division is the likely one), restate the rule so that it can, keeping the theme and the verdict.

- [ ] **Step 1: Write `test_play.py`** (run with `python3 -m unittest`), with these tests on fixed strings, using the two refusals from the spike as fixtures (a `NoProofFound … in \`claim\`` line with `` `price` = `1` `` and `` `coins` = `0` ``, and a `TypeMismatch: in \`guess\`` line):
  - `test_compose_without_guess_is_the_source`
  - `test_compose_adds_the_guess`: `compose(src, [6, 5])` ends with `guess : ok 6 5 ≡ false\nguess = refl\n`
  - `test_judge_proved`: exit 0, no errors → `{"claim": "proved", "values": None, "guess": None}`
  - `test_judge_broken_reads_values`: → `values == {"price": 1, "coins": 0}`
  - `test_judge_missing_input_is_none`: inputs `["price", "coins", "extra"]` → `values["extra"] is None`
  - `test_judge_guess_right_and_wrong`: claim refused alone → `"right"`; both refused → `"wrong"`
  - `test_judge_rejects_parse_error_and_limits`: a `Parse` line, exit 2 and exit 3 each raise `ValueError`
- [ ] **Step 2: Run it.** `cd demo/game && python3 -m unittest test_play` fails: no `play` module.
- [ ] **Step 3: Write `play.py`.** `judge` matches refusals by the declaration named after `in` and reads values with the pattern `` `NAME` = `DIGITS` `` inside the `claim` refusal only.
- [ ] **Step 4: Run it.** All tests pass.
- [ ] **Step 5: Write `check.sh`.** For each round it checks, with the real AnTT in a temporary project (`src/Lib.antt` = `pub mod Round`, the composed text as `src/Round.antt`): the verdict equals `holds`; each of `breaks` is judged `right` and each of `safe` is `wrong`; for a round that breaks, AnTT's own values (with 0 for any `None`) are judged `right`; `why` has at most two sentences. It prints one line a round and exits 1 on any failure. `--round ID` checks one.
- [ ] **Step 6: Run it.** `demo/game/check.sh` fails: no rounds.
- [ ] **Step 7: Write the ten rounds and `rounds.json`,** one at a time, running `demo/game/check.sh --round ID` after each. `code` is pseudo-code of at most six lines with words, not symbols, for branches ("if … otherwise …").
- [ ] **Step 8: Run it.** `demo/game/check.sh` prints ten `ok` lines and exits 0.
- [ ] **Step 9: Commit.** `git add demo/game && git commit -m "Add the rounds of Proof or Bust and their check"`

### Task 2: The checker's `/play` route

**Files:**
- Modify: `demo/site/container/server.py`, `Dockerfile`, `prepare.sh`, `test.sh`

**Interfaces:**
- Consumes: `play.compose`, `play.judge`, `play.load_rounds`.
- Produces: `POST /play {"round": "r02_levelup", "guess": [100]}` (`guess` optional) → 200 `{"claim", "values", "guess", "why", "source", "ms"}`, where `why` and `source` are the round's. 400 for an unknown round, a guess of the wrong length, or a value that is not a whole number from 0 to 1,000,000 (booleans and floats included). 503 when the queue is full, as `/check`. 500 with `{"error"}` if `judge` raises.

- [ ] **Step 1: Add cases to `test.sh`** (they fail: 404): `r01_xp` with no guess → `claim` `proved`; `r02_levelup` with `[100]` → `broken` and `guess` `right`, with `why` and `source` non-empty; `r02_levelup` with `[5]` → `guess` `wrong`; `r02_levelup` with `[-1]`, `[1.5]`, `[1000001]`, `[true]`, `[1, 2]` and round `nope` → 400.
- [ ] **Step 2: Run it.** `demo/site/build.sh && demo/site/container/test.sh` fails on the new cases.
- [ ] **Step 3: Implement.** `prepare.sh` copies `demo/game/{antt-project.json,play.py,rounds.json,rounds}` to `context/demo/game/`. The Dockerfile copies it to `/app/demo/game/` and, in the cache-warming step, also checks every round once (ignoring refusals) so the modules they import are cached, then removes the cache's `game.*` entries. `server.py` factors the run of AnTT out of `check()` into `run_antt(project: str, module: str, source: str) -> tuple[int, str, int]` (exit status, output, milliseconds; raises `TimeoutError`), used by both routes.
- [ ] **Step 4: Run it.** `test.sh` passes, and each `/play` answers in under a second.
- [ ] **Step 5: Commit.** `git commit -am "Add the checker's /play route for the game"`

### Task 3: The Worker's `/api/play`

**Files:**
- Modify: `demo/site/src/worker.ts`

**Interfaces:**
- Produces: `POST /api/play`, JSON body, passed unchanged to the container's `/play` and answered unchanged, under the same rate limiter with its own key prefix. Same 405, 415, 413 and 429 as `/api/check`.

- [ ] **Step 1: Add `"/api/play": "/play"` to the route table** and treat it as `/check` is treated (JSON body, POST).
- [ ] **Step 2: Verify.** With `npx cf dev` running: `curl -s -X POST localhost:8787/api/play -H 'content-type: application/json' -d '{"round":"r02_levelup","guess":[100]}'` prints `"guess": "right"`; a `GET` prints 405.
- [ ] **Step 3: Commit.** `git commit -am "Pass /api/play to the checker"`

### Task 4: The game page

**Files:**
- Create: `demo/site/game-core.js` (an ES module, no DOM), `demo/site/game.js`, `demo/site/pages/game.md`, `demo/site/test/game-core.test.mjs`
- Modify: `demo/site/build.mjs`, `demo/site/style.css`, `demo/site/package.json`

**Interfaces:**
- Consumes: `/api/play`; `rounds.json`.
- Produces, in `game-core.js`:
  - `scoreRound({holds, bet, tries, broke, streak}) -> {points, streak, square}`: `bet` is `"true"` or `"break"`; `tries` is 1 to 3; `broke` says whether a guess was right; `streak` is the count of right bets before this round. `square` is `"🟩"` (right bet, and proved or broken by the player), `"🟨"` (right bet, values missed) or `"🟥"`.
  - `rank(total) -> string`: below 450 "Button Masher", below 900 "Rookie Tester", below 1300 "Glitch Finder", below 1650 "Exploit Expert", else "Bug Hunter".
  - `shareText(squares: string[], total: number) -> string`: `Proof or Bust: 1250 points (Glitch Finder)\n🟩🟥…\nhttps://rattle.andernet.dev/game`.
  - `parseGuess(text: string) -> number | null`: a whole number from 0 to 1,000,000, else `null`.
- `build.mjs` gets a `{{game}}` directive, a page entry `{ src: "demo/site/pages/game.md", links: "demo/game.md", out: "game", nav: "Play" }` placed second in the navigation, and copies `game.js` and `game-core.js`. The embedded data is each round's `id, title, story, code, claim, inputs` and nothing else.

- [ ] **Step 1: Write `game-core.test.mjs`** with `node:test`:
  - `scoreRound` for each row of the spec's table: holds/true → 100; holds/break → 0 and streak 0; breaks/true → 0; breaks/break with `broke` on tries 1, 2, 3 → 200, 150, 125; three misses → 100 and `"🟨"`.
  - streak: a right bet with `streak: 2` adds 25 and returns `streak: 3`; with `streak: 1` adds nothing.
  - `rank(449)`, `rank(450)`, `rank(1649)`, `rank(1650)`.
  - `parseGuess` of `""`, `"-1"`, `"1.5"`, `"abc"`, `"1000001"`, `" 42 "`, `"0"` → `null, null, null, null, null, 42, 0`.
  - `shareText(["🟩", "🟥"], 100)` equals the exact string above with its rank.
- [ ] **Step 2: Run it.** `cd demo/site && node --test test/` fails: no module. Add `"test:unit": "node --test test/"` to `package.json`.
- [ ] **Step 3: Write `game-core.js`.** Tests pass.
- [ ] **Step 4: Write the page and `game.js`.** Screens: the rules card with a Start button; a round (story, code, claim, the two bet buttons, then one number field per input and "Check it"); the reveal (the outcome line, AnTT's values with "any number" for a missing one, the "why", a "Show the real AnTT" toggle, and Next); the end screen (score, rank, squares, "Copy result", "Play again", a link to the playground). The score, streak and "Round N of 10" stay at the top. State is kept in `sessionStorage` after every change and restored on load; the best score is in `localStorage`. While a request runs, the buttons are disabled. If it fails or answers anything but 200, the round shows "The referee didn't answer. Try again." and stays as it was.
- [ ] **Step 5: Add a build-time guard** in `build.mjs`: the build stops if the rendered `game.html` contains any round's `why` text or the string `claim :`.
- [ ] **Step 6: Play it in a browser** with `npx cf dev` and a throwaway Playwright script (not committed), at 1100 px and 390 px, light and dark. Check: a full game played from `rounds.json`'s own answers scores 1800 and ranks "Bug Hunter"; a full game of wrong bets scores 0; a field with `-1` shows the message and sends no request; a double click on "Check it" sends one request; a reload in round 4 returns to round 4 with the score; with the dev server stopped, the retry message shows and the round can be replayed after a restart; every control is reachable and usable with Tab, Enter and Space; no console errors; no horizontal scrolling at 390 px.
- [ ] **Step 7: Commit.** `git add demo/site && git commit -m "Add the Proof or Bust page"`

### Task 5: Wire it in, deploy, and open the pull request

**Files:**
- Modify: `demo/site/pages/index.md`, `demo/site/README.md`, `demo/README.md`, `.github/workflows/demo.yml`

- [ ] **Step 1: Link the game.** The home page's first link is to the game; `demo/README.md` mentions it beside the playground; `demo/site/README.md` gets a row in the pages table and a short section on how a round is checked and how to add one (`demo/game/check.sh --round ID`).
- [ ] **Step 2: CI.** After the exercises step, add "Game rounds" running `demo/game/check.sh` and `python3 -m unittest` in `demo/game`; after the checker test, add "Game unit tests" running `npm run test:unit` in `demo/site`.
- [ ] **Step 3: Run everything.** `demo/game/check.sh`, `demo/site/build.sh`, `demo/site/container/test.sh`, `npm run test:unit`, `npx cf build`: all pass.
- [ ] **Step 4: Deploy** with `npx cf deploy` from `demo/site` (the Cloudflare sign-in may need renewing), then play one holding and one breaking round on the live `/game` through Cloudflare's browser rendering.
- [ ] **Step 5: Commit, push to `claude/peaceful-gauss-c2bpl1`, and open the pull request.**
