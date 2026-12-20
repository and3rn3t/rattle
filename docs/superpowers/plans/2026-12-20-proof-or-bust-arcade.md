# Proof or Bust, Arcade Edition: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite the game at `/game` in Rust with Leptos, compiled to WebAssembly, with the arcade-neon look, a strip that shows what the referee did, an effects layer, and iPhone behaviour that follows Apple's Human Interface Guidelines.

**Architecture:** A Rust crate, `demo/site/game/`, builds ordinary page elements with Leptos inside `#game`, and draws effects on two canvases in the stage. Everything that can be decided without a browser (scoring, what each outcome shows, the slow-device rule, the particle physics) lives in modules with no page code and is tested with `cargo test`. The site's build compiles the crate, copies it beside the pages, and guards its size and its content. The checker, the Worker and the rounds' texts do not change.

**Tech Stack:** Rust 1.97.0, `leptos` 0.8 (`csr`), `wasm-bindgen` 0.2.130, `web-sys`, `serde`/`serde_json`; WebGL 2, 2D canvas, the View Transitions API, CSS `@property`; Node (`build.mjs`), Playwright 1.63.0 with `node:test`.

**Spec:** [`docs/superpowers/specs/2026-12-20-proof-or-bust-arcade-design.md`](../specs/2026-12-20-proof-or-bust-arcade-design.md). The look is the first column of [`2026-12-20-proof-or-bust-arcade-mockup.html`](../specs/2026-12-20-proof-or-bust-arcade-mockup.html), which is a picture to match and not code to reuse.

**The behaviour to carry over** is the game as it is at commit `c1c5d23d9`: `git show c1c5d23d9:demo/site/game.js` and `git show c1c5d23d9:demo/site/game-core.js`. Where this plan says "as today", that file is the reference, sentence for sentence.

## Global Constraints

- The browser test `demo/site/test/e2e/game.e2e.mjs` keeps its eleven scenarios unchanged in what they check. Scenarios are added; none is weakened.
- Ids, `data-action` values, `data-outcome` values and field ids stay as today: `#game`, `#game-data`, `#game-round`, `#game-score`, `#game-title`, `#game-outcome` (with `data-outcome` in `proved | not-broken | busted | broke-it | miss | out-of-tries` and `data-tries`), `#game-error`, `#game-total`, `#game-rank`, `.field-error`, `.squares`, `#guess-<input name>`, and actions `start`, `bet-true`, `bet-break`, `check`, `next`, `again`, `change-bet`, `copy`, `start-over`, `restart-yes`, `restart-no`.
- `#game` has exactly one child, and it is an element: `div.stage`. The only `details` inside `#game` is "Show the real AnTT". (The test reads `#game details` and requires every child of `#game` to be an element.)
- `#game-score`'s text is always the final score. A count-up is drawn over it and never written into it.
- `POST /api/play` with `{round, guess?, final?}` and `POST /api/warm` on load, as today. `sessionStorage` key `proof-or-bust`, `localStorage` key `proof-or-bust:best`, both optional.
- No answer in the page or the compiled game. The crate never reads `demo/game/rounds.json` outside `#[cfg(test)]`.
- Timing: clicks are ignored for 400 ms after a screen change; a request is given up after 30 000 ms; the morph between rounds lasts 300 ms, so that it ends inside the 400 ms (a view transition swallows clicks while it runs); every other animation is at most 500 ms, except confetti and shards at 1 200 ms. Nothing waits for an animation.
- Palette, exactly: background `#0a0c1c`, glows `#2b1055` and `#06324a`, text `#eef0ff`, cyan `#22d3ee`, pink `#fb4d8a`, green `#4ade80`, yellow `#facc15`, violet `#a855f7`, code `#a5f3fc` on `#070914`. Text sits on a solid or near-solid panel and has contrast of at least 4.5 to 1.
- Reduced motion: still grid, no particles, no morph, no shake, no count-up. The stamp, crack, shield and strip are still drawn.
- Download: `arcade_bg.wasm` plus `arcade.js`, gzipped, at most 256 000 bytes.
- iPhone: every control at least 44 by 44 CSS px; guess fields `inputmode="numeric"` with text of at least 16 px; system fonts only (`system-ui`, `ui-monospace`); the viewport tag stays without `viewport-fit=cover` and without `user-scalable=no`.
- Canvases and pictures are `aria-hidden="true"`. Only the files in `demo/site/game/art/` are ever set as markup; everything from the referee is set as text.
- Commits end with the two attribution lines this repository's sessions use. No model names in code, commits or the PR.

## Review Focus

Conditions the spec implies and a player will meet. Each has a test in the task that owns the code.

1. **A saved game the new code cannot read** (the old version's, or garbage, in `sessionStorage`): the page starts a fresh game with no error. Task 3.
2. **A long gap between frames** (a tab that was hidden, a phone that was locked), and **Low Power Mode's 30 frames a second**: neither counts as a slow device. Task 1.
3. **Safari takes the graphics context away**: the stage shows its still gradient, and the round in play can be finished. Task 6.
4. **The phone is turned mid-round**: the canvases follow the stage, the typed numbers stay, and nothing scrolls sideways. Task 7.
5. **The largest text size on the narrowest iPhone** (320 px wide, text at 135%), on the round with three fields: nothing scrolls sideways and no control drops below 44 px. Task 7.

## Files

```
demo/site/game/                    the crate (new)
  Cargo.toml, Cargo.lock, rust-toolchain.toml, build.sh, .gitignore
  art/<name>.svg                   ten round pictures
  src/lib.rs                       the start function: mounts the game, starts the effects
  src/rules.rs                     scoring, ranks, share text, guesses           (no page code)
  src/story.rs                     what each outcome shows                        (no page code)
  src/perf.rs                      the slow-device rule                           (no page code)
  src/fx/sim.rs                    particle physics                               (no page code)
  src/state.rs                     the game's state, saved and loaded
  src/api.rs                       the request to the referee
  src/art.rs                       picture name -> SVG
  src/ui/                          the Leptos components (split is the builder's)
  src/fx/mod.rs, grid.rs, draw.rs  the frame loop, the shader, drawing particles
demo/site/game-boot.js             loads the game, or says that it could not (new)
demo/site/arcade.css               the stage's styles (new; replaces the .game block in style.css)
demo/site/manifest.webmanifest, icons/   Add to Home Screen (new)
demo/site/build.mjs, build.sh, pages/game.md, package.json, .gitignore, README.md   (modified)
demo/site/test/build.test.mjs      the build's guards (new)
demo/site/test/e2e/game.e2e.mjs, serve.mjs, run.sh                                   (modified)
demo/site/game.js, game-core.js, test/game-core.test.mjs                             (deleted in Task 3)
demo/game/rounds.json              gains "picture" per round
.github/workflows/demo.yml         Rust, the crate's tests, WebKit
```

---

### Task 1: The rules, in Rust

**Files:**
- Create: `demo/site/game/Cargo.toml`, `rust-toolchain.toml`, `.gitignore` (`target/`, `pkg/`, `.tools/`), `src/lib.rs`, `src/rules.rs`, `src/story.rs`, `src/perf.rs`, `src/fx/mod.rs`, `src/fx/sim.rs`
- Test: `#[cfg(test)]` modules in each of the four pure files

**Interfaces:**
- Produces, in `rules.rs`:
  ```rust
  pub const MAX_GUESS: u32 = 1_000_000;
  pub const TRIES: u8 = 3;
  #[derive(Clone, Copy, PartialEq, Debug)] pub enum Bet { True, Break }
  #[derive(Clone, Copy, PartialEq, Debug)] pub enum Square { Green, Yellow, Red }   // 🟩 🟨 🟥
  impl Square { pub fn emoji(self) -> &'static str }
  pub struct Scored { pub points: u32, pub streak: u32, pub square: Square }
  pub fn score_round(holds: bool, bet: Bet, tries: u8, broke: bool, streak: u32) -> Scored
  pub fn rank(total: u32) -> &'static str
  pub fn stars(total: u32) -> u8                       // 1 for "Button Masher" … 5 for "Bug Hunter"
  pub fn share_text(squares: &[Square], total: u32) -> String
  pub fn parse_guess(text: &str) -> Option<u32>
  pub fn describe_squares(squares: &[Square]) -> String
  pub fn describe_track(squares: &[Square], rounds: usize) -> String
  ```
- Produces, in `story.rs`:
  ```rust
  #[derive(Clone, Copy, PartialEq, Debug)] pub enum Outcome { Proved, NotBroken, Busted, BrokeIt, Miss, OutOfTries }
  impl Outcome { pub fn key(self) -> &'static str }    // the data-outcome value
  pub fn outcome(holds: bool, bet: Bet, broke: bool, tries: u8) -> Outcome
  #[derive(Clone, Copy, PartialEq, Debug)] pub enum Tone { Good, Bad, Mid }
  #[derive(Clone, Copy, PartialEq, Debug)] pub enum Mark { Crack, Shield }
  pub struct Story {
      pub title: &'static str,            // "Proved!" and so on, as today
      pub tone: Tone,
      pub stamp: Option<&'static str>,    // None for a miss
      pub mark: Option<Mark>,             // None for a miss
      pub wrong_bet: bool,                // the claim card shakes
      pub line: &'static str,             // the number line's data-line value
      pub did: &'static str,              // step 2's words
      pub verdict: &'static str,          // step 3's words
  }
  pub fn story(o: Outcome) -> Story
  ```
- Produces, in `perf.rs`:
  ```rust
  pub const IDLE_FRAME_MS: f64 = 1000.0 / 30.0;
  pub struct FrameWatch { /* private */ }
  impl FrameWatch {
      pub fn new() -> Self;
      /// Takes the time between two frames in a row. True once, when the device counts as slow.
      pub fn frame(&mut self, ms: f64) -> bool;
  }
  ```
- Produces, in `fx/sim.rs`:
  ```rust
  #[derive(Clone, Copy, PartialEq, Debug)] pub enum Burst { Sparks, Shards, Confetti }
  impl Burst { pub fn count(self, stepped: bool) -> usize; pub fn life_ms(self) -> f64 }
  #[derive(Clone, Copy)] pub struct Particle { pub x: f32, pub y: f32, pub vx: f32, pub vy: f32, pub age_ms: f32, pub life_ms: f32, pub hue: u8, pub kind: Burst }
  pub const MAX_LIVE: usize = 300;
  pub struct Sim { /* private */ }
  impl Sim {
      pub fn new(seed: u32) -> Self;
      pub fn burst(&mut self, kind: Burst, x: f32, y: f32, stepped: bool);
      pub fn step(&mut self, dt_ms: f32);
      pub fn live(&self) -> &[Particle];
  }
  ```

- [ ] **Step 1: Scaffold the crate.** `Cargo.toml`: package `proof-or-bust`, edition 2024, `[lib] crate-type = ["cdylib", "rlib"]`, dependencies `leptos = { version = "0.8", features = ["csr"] }`, `wasm-bindgen = "=0.2.130"`, `wasm-bindgen-futures`, `web-sys`, `js-sys`, `serde` (derive), `serde_json`; release profile `opt-level = "z"`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, `strip = "debuginfo"`. `rust-toolchain.toml`: `channel = "1.97.0"`, `targets = ["wasm32-unknown-unknown"]`, `profile = "minimal"`. `lib.rs` declares the modules and nothing else yet.

- [ ] **Step 2: Write the failing tests for `rules.rs`.** Port each of the twelve tests of `git show c1c5d23d9:demo/site/test/game-core.test.mjs`, one Rust test per test, the same name in snake case, the same inputs and expected values. Add:
  ```rust
  #[test] fn stars_follow_the_ranks() {
      assert_eq!([0, 449, 450, 900, 1300, 1650, 1800].map(stars), [1, 1, 2, 3, 4, 5, 5]);
  }
  #[test] fn the_track_is_described_in_words() {
      use Square::*;
      assert_eq!(describe_track(&[Green, Red], 10), "Round 1: right. Round 2: wrong bet. Round 3: playing now. 7 rounds to go.");
      assert_eq!(describe_track(&[], 10), "Round 1: playing now. 9 rounds to go.");
      assert_eq!(describe_track(&[Green; 9], 10), "Round 1: right. Round 2: right. Round 3: right. Round 4: right. Round 5: right. Round 6: right. Round 7: right. Round 8: right. Round 9: right. Round 10: playing now.");
      assert_eq!(describe_track(&[Yellow; 10], 10), describe_squares(&[Yellow; 10]));
  }
  ```
  ("1 round to go." in the singular.)

- [ ] **Step 3: Write the failing tests for `story.rs`.**
  ```rust
  #[test] fn outcomes_follow_the_bet_and_the_reply() {
      use {Bet::*, Outcome::*};
      assert_eq!(outcome(true, True, false, 0), Proved);
      assert_eq!(outcome(true, Break, false, 1), NotBroken);
      assert_eq!(outcome(false, True, false, 0), Busted);
      assert_eq!(outcome(false, Break, true, 2), BrokeIt);
      assert_eq!(outcome(false, Break, false, 1), Miss);
      assert_eq!(outcome(false, Break, false, 2), Miss);
      assert_eq!(outcome(false, Break, false, 3), OutOfTries);
      assert_eq!([Proved, NotBroken, Busted, BrokeIt, Miss, OutOfTries].map(Outcome::key),
                 ["proved", "not-broken", "busted", "broke-it", "miss", "out-of-tries"]);
  }
  ```
  and one test, `each_outcome_tells_its_story`, that asserts every field of `story(o)` for all six outcomes against this table:

  | Outcome | title | tone | stamp | mark | wrong_bet | line | did | verdict |
  |---|---|---|---|---|---|---|---|---|
  | Proved | `Proved!` | Good | `PROVED` | Shield | no | `all` | `AnTT checked every possible number at once. A test could only try some.` | `The claim is always true.` |
  | Busted | `Busted!` | Bad | `BUSTED` | Crack | yes | `stopped` | `The proof failed. AnTT found numbers that break the claim.` | `The claim is not always true.` |
  | BrokeIt | `You broke it!` | Good | `BROKEN` | Crack | no | `yours-breaks` | `AnTT put your numbers into the rule. They break the claim.` | `The claim is not always true.` |
  | NotBroken | `Not broken.` | Bad | `NOT BROKEN` | Shield | yes | `yours-safe-all` | `Your numbers don't break it, and AnTT proved that no numbers do.` | `The claim is always true.` |
  | Miss | `It does break, but not with those numbers.` | Mid | none | none | no | `yours-safe` | `AnTT put your numbers into the rule. They don't break the claim.` | `Not yet.` |
  | OutOfTries | `Out of tries.` | Mid | `OUT OF TRIES` | Crack | no | `yours-safe-theirs` | `Your numbers don't break it. AnTT found numbers that do.` | `The claim is not always true.` |

- [ ] **Step 4: Write the failing tests for `perf.rs`.** A helper `feed(w, ms, n) -> usize` returns how many of `n` calls to `frame(ms)` returned true.
  ```rust
  #[test] fn two_seconds_of_slow_frames_step_down_once() { let mut w = FrameWatch::new(); assert_eq!(feed(&mut w, 41.0, 200), 1); }
  #[test] fn less_than_two_seconds_is_too_soon()         { let mut w = FrameWatch::new(); assert_eq!(feed(&mut w, 41.0, 48), 0); }   // 1 968 ms
  #[test] fn forty_ms_exactly_is_not_slow()              { let mut w = FrameWatch::new(); assert_eq!(feed(&mut w, 40.0, 500), 0); }
  #[test] fn sixty_and_thirty_frames_a_second_are_not_slow() {
      let mut w = FrameWatch::new(); assert_eq!(feed(&mut w, 16.7, 600) + feed(&mut w, 33.4, 600), 0);   // 30 a second is Low Power Mode
  }
  #[test] fn the_two_seconds_slide() { let mut w = FrameWatch::new(); feed(&mut w, 16.7, 300); assert_eq!(feed(&mut w, 60.0, 60), 1); }
  #[test] fn a_long_gap_is_a_pause_not_a_slow_frame() {
      let mut w = FrameWatch::new(); feed(&mut w, 39.0, 40);
      assert!(!w.frame(5000.0)); assert_eq!(feed(&mut w, 16.7, 300), 0);
  }
  ```
  The rule: keep the frames of the last 2 000 ms; slow when they span at least 2 000 ms and their mean is over 40. A gap over 500 ms is a pause: it is dropped and the window starts again.

- [ ] **Step 5: Write the failing tests for `fx/sim.rs`.**
  ```rust
  #[test] fn bursts_have_their_counts_and_half_when_stepped() {
      use Burst::*;
      assert_eq!([Sparks, Shards, Confetti].map(|b| b.count(false)), [24, 14, 120]);
      assert_eq!([Sparks, Shards, Confetti].map(|b| b.count(true)), [12, 7, 60]);
  }
  #[test] fn particles_fall_and_die() {
      let mut s = Sim::new(7); s.burst(Burst::Shards, 100.0, 50.0, false);
      assert_eq!(s.live().len(), 14);
      let before: f32 = s.live().iter().map(|p| p.vy).sum();
      s.step(100.0);
      assert!(s.live().iter().map(|p| p.vy).sum::<f32>() > before, "gravity pulls down");
      for _ in 0..13 { s.step(100.0); }
      assert!(s.live().is_empty(), "all gone after 1 200 ms");
  }
  #[test] fn sparks_are_gone_in_half_a_second() { let mut s = Sim::new(7); s.burst(Burst::Sparks, 0.0, 0.0, false); for _ in 0..6 { s.step(100.0); } assert!(s.live().is_empty()); }
  #[test] fn there_are_never_more_than_the_cap() { let mut s = Sim::new(7); for _ in 0..10 { s.burst(Burst::Confetti, 0.0, 0.0, false); } assert!(s.live().len() <= MAX_LIVE); }
  #[test] fn the_same_seed_gives_the_same_burst() {
      let (mut a, mut b) = (Sim::new(3), Sim::new(3)); a.burst(Burst::Sparks, 1.0, 2.0, false); b.burst(Burst::Sparks, 1.0, 2.0, false);
      assert!(a.live().iter().zip(b.live()).all(|(p, q)| p.vx == q.vx && p.vy == q.vy));
  }
  ```
  Lives: sparks 500 ms, shards and confetti 1 200 ms. Random numbers come from a small generator inside `Sim` (xorshift), not from the browser.

- [ ] **Step 6: Run the tests to see them fail.**
  Run: `cd demo/site/game && cargo test`
  Expected: it does not compile, with "cannot find function" errors for the names above and no others.

- [ ] **Step 7: Implement the four modules.** `rules.rs` is a port of `game-core.js`.

- [ ] **Step 8: Run the tests.**
  Run: `cd demo/site/game && cargo test`
  Expected: `test result: ok. 27 passed; 0 failed`, and no warnings.

- [ ] **Step 9: Commit** `Cargo.lock` with the rest: "Proof or Bust's rules, in Rust".

---

### Task 2: Build the crate with the site

**Files:**
- Create: `demo/site/game/build.sh`, `demo/site/game/art/{star,arrow-up,heart,trophy,chest,tag,potion,trade,dial,boss}.svg`, `demo/site/game/src/art.rs`, `demo/site/test/build.test.mjs`
- Modify: `demo/site/build.sh`, `demo/site/build.mjs`, `demo/site/test/e2e/serve.mjs`, `demo/game/rounds.json`, `demo/site/game/src/lib.rs`, `.github/workflows/demo.yml`, `demo/site/README.md`
- Test: `demo/site/test/build.test.mjs`, and a test in `art.rs`

**Interfaces:**
- Produces: `demo/site/game/build.sh` writes `demo/site/game/pkg/arcade.js` and `pkg/arcade_bg.wasm`. `build.mjs` copies them to `public/arcade/`.
- Produces, exported from `build.mjs`:
  ```js
  export function checkNoSpoilers(text, where)      // throws if `text` holds a round's why, "claim :", '"holds"' or '"breaks"'
  export function checkPictures(rounds, artDir)     // throws if a round has no picture, or names one with no <artDir>/<name>.svg
  export function gameSize(pkgDir)                  // gzipped bytes of arcade_bg.wasm + arcade.js
  export const GAME_BUDGET = 256_000;
  export function checkBudget(bytes)                // throws above GAME_BUDGET
  ```
  `main()` turns a throw into the build's usual `die`.
- Produces, in `art.rs`: `pub fn picture(name: &str) -> Option<&'static str>` (the SVG text, by `include_str!`) and `pub const PICTURES: [&str; 10]`.
- Produces: each round in `rounds.json` and in the page's `#game-data` has `"picture"`: `r01_xp` star, `r02_levelup` arrow-up, `r03_heal` heart, `r04_highscore` trophy, `r05_loot` chest, `r06_coupon` tag, `r07_potion` potion, `r08_trade` trade, `r09_speed` dial, `r10_boss` boss.
- In this task the page still loads `game.js`. The game moves over in Task 3.

- [ ] **Step 1: Write the failing tests** in `test/build.test.mjs` (`node:test`), using a temporary directory for the files:
  - `a page or a compiled file with an answer stops the build`: `checkNoSpoilers` throws for a text containing the first round's `why`, for `claim : x`, for `"holds"`, for `"breaks"`; it does not throw for `{"picture":"star"}`.
  - `a round must name a picture that exists`: `checkPictures` throws with a message naming `r01_xp` when its picture is `"dragon"`, and when it has none; it passes for the real `rounds.json` and `demo/site/game/art`.
  - `the game's size is measured compressed, and has a budget`: `gameSize` of a directory holding a 1 000 000-byte `arcade_bg.wasm` of zeros and a small `arcade.js` is under 5 000; `checkBudget(256_000)` passes and `checkBudget(256_001)` throws.

  And in `art.rs`: `every_file_in_art_is_a_picture` reads `art/` with `std::fs` and asserts its `.svg` names, sorted, equal `PICTURES` sorted, and that `picture(name)` is `Some` for each and `None` for `"dragon"`.

- [ ] **Step 2: Run them to see them fail.**
  Run: `cd demo/site && npm run test:unit`
  Expected: `build.test.mjs` fails with "does not provide an export named 'checkPictures'". (The twelve old tests still pass.)

- [ ] **Step 3: Draw the ten pictures.** Each is a 48 by 48 `viewBox`, strokes in `currentColor`, no text, no script, no fixed colours, so the stage can colour and glow it.

- [ ] **Step 4: Add `"picture"` to the ten rounds,** export and implement the four functions, and in `main()`: call `checkPictures`; pass `picture` through in `game()`; after the pages are written copy `game/pkg/arcade.js` and `arcade_bg.wasm` to `public/arcade/`, run `checkNoSpoilers` on each (the `.wasm` read as `latin1`), then `checkBudget(gameSize(...))`, and print `build.mjs: the game is <N> KB compressed (budget 250 KB)`.

- [ ] **Step 5: Write `game/build.sh`.** It runs `cargo build --release --target wasm32-unknown-unknown --lib` in the crate; gets `wasm-bindgen` 0.2.130 (uses one on `PATH` if `wasm-bindgen --version` says 0.2.130, otherwise downloads `https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.130/wasm-bindgen-0.2.130-x86_64-unknown-linux-musl.tar.gz` into `game/.tools/`, checking sha256 `9687f3bb551b9f66f37ed32a40d7913a00f7962db653054e56857bc306c3227f`; on another kind of machine it says to `cargo install wasm-bindgen-cli --version 0.2.130`); then runs `wasm-bindgen --target web --no-typescript --out-name arcade --out-dir pkg target/wasm32-unknown-unknown/release/proof_or_bust.wasm`. `demo/site/build.sh` calls it before `node build.mjs`. Give `lib.rs` a `#[wasm_bindgen(start)]` function that does nothing yet. `wasm-opt` is not run unless Task 8's size check needs it.

- [ ] **Step 6: Serve it.** `serve.mjs`'s `types` gains `".wasm": "application/wasm"` and `".webmanifest": "application/manifest+json"`, and serves `.png` as `image/png`.

- [ ] **Step 7: CI.** In `demo.yml`, before "Build the website's pages": a step that caches `~/.cargo/registry`, `~/.cargo/git`, `demo/site/game/target` and `demo/site/game/.tools`, keyed on `demo/site/game/Cargo.lock` and `rust-toolchain.toml`; and a step "Game rules" that runs `cargo test` in `demo/site/game` (the toolchain file installs Rust and the target). Rename "Game unit tests" to "Build guards".

- [ ] **Step 8: Run everything.**
  Run: `cd demo/site && npm run test:unit && (cd game && cargo test) && ./build.sh`
  Expected: unit tests pass (15), `cargo test` passes (28), and the build prints `build.mjs: the game is … KB compressed (budget 250 KB)` and leaves `public/arcade/arcade.js` and `public/arcade/arcade_bg.wasm`.

- [ ] **Step 9: Commit:** "Build the game's crate with the site".

---

### Task 3: The game, in Leptos

The same game as today, drawn by Rust, with today's plain looks. The eleven scenarios are the test.

**Files:**
- Create: `demo/site/game-boot.js`, `demo/site/game/src/state.rs`, `src/api.rs`, `src/ui/*.rs`
- Modify: `demo/site/game/src/lib.rs`, `demo/site/build.mjs`, `demo/site/test/e2e/game.e2e.mjs`, `demo/site/package.json`, `.github/workflows/demo.yml`
- Delete: `demo/site/game.js`, `demo/site/game-core.js`, `demo/site/test/game-core.test.mjs`
- Test: `demo/site/test/e2e/game.e2e.mjs`, `state.rs`'s own tests

**Interfaces:**
- Consumes: everything Task 1 produces; `picture` in `#game-data` (kept in the round's data, not drawn yet).
- Produces: the page markup from `game()` in `build.mjs`:
  ```html
  <div class="game" id="game"><div class="stage"><p class="loading">Loading the game…</p></div></div>
  <noscript><p>The game needs JavaScript.</p></noscript>
  <script type="application/json" id="game-data">…</script>
  <script type="module" src="/game-boot.js"></script>
  ```
- Produces: `game-boot.js` imports `/arcade/arcade.js` and awaits its default export. If either throws, it replaces the stage's content with `<p id="game-failed" role="alert">The game couldn't start in this browser. You can still <a href="/playground">write a proof in the playground</a> or <a href="/tour">watch AnTT catch a bug in a bank</a>.</p>`.
- Produces, in `state.rs`:
  ```rust
  #[derive(Clone, PartialEq, Serialize, Deserialize)] pub struct Game { pub screen: Screen, pub index: usize, pub score: u32, pub streak: u32, pub squares: Vec<Square>, pub round: Round }
  pub enum Screen { Rules, Round, End }
  pub struct Round { pub bet: Option<Bet>, pub tries: u8, pub fields: BTreeMap<String, String>, pub miss: Option<Vec<u32>>, pub result: Option<RoundResult> }
  pub struct RoundResult { pub outcome: Outcome, pub points: u32, pub guess: Option<Vec<u32>>, pub values: Option<BTreeMap<String, serde_json::Value>>, pub why: String, pub source: String }
  pub fn save(game: &Game) -> String                             // {"v":2,"game":{…}}
  pub fn restore(saved: Option<&str>, rounds: usize) -> Game     // a fresh game unless `saved` is {"v":2,"game":…} with index < rounds
  ```
  (`Bet`, `Square` and `Outcome` gain serde derives.)
- Produces: the stage element, `div.stage`, which later tasks style and give attributes to. The `ui` module exposes one component, `App`, mounted into `#game` after its children are removed.

- [ ] **Step 1: Write the failing tests.** In `state.rs`:
  ```rust
  #[test] fn a_game_that_cannot_be_read_starts_fresh() {
      for saved in [None, Some(""), Some("null"), Some("{"), Some("[1,2]"), Some(r#"{"screen":"round","index":99,"score":0,"streak":0,"squares":[],"round":{}}"#),
                    Some(r#"{"screen":"round","index":2,"score":300,"streak":2,"squares":["🟩","🟩"],"round":{"bet":"break","tries":1,"fields":{},"miss":[99],"result":null}}"#)] {
          assert!(restore(saved, 10) == Game::fresh(), "{saved:?}");
      }
  }
  #[test] fn a_saved_game_comes_back() { let mut g = Game::fresh(); g.screen = Screen::Round; g.index = 4; g.score = 500; assert!(restore(Some(&save(&g)), 10) == g); }
  ```
  (The last "cannot be read" case is the old JavaScript's format, which has no `"v"`.)

  In `game.e2e.mjs`, two scenarios:
  - `a saved game from an older version starts a fresh game`: an init script sets `sessionStorage["proof-or-bust"]` to the old-format string above; the rules card and `[data-action="start"]` are shown, `page.errors` is empty, and a round can be started.
  - `a game that cannot be downloaded says so`: with `page.route("**/arcade_bg.wasm", (r) => r.abort())`, `#game-failed` appears, holds links to `/playground` and `/tour`, and `tidy(page)` is true. (This scenario expects console errors; it does not assert on `page.errors`.)

- [ ] **Step 2: Move the page over, and see the suite fail.** Change `game()` in `build.mjs` to the markup above, add `game-boot.js` to the copied files in place of `game.js` and `game-core.js`, delete those two files and `test/game-core.test.mjs`.
  Run: `cd demo/site && ./build.sh && npm run test:e2e`
  Expected: every scenario fails waiting for `[data-action="start"]`, except the download one, which passes on the boot script alone.

- [ ] **Step 3: Write the game.** Port `game.js` screen by screen, with its sentences, element kinds, classes, ids and attributes as today, and these rules, which the port must not lose:
  - **Focus after a change,** as today: Start, Next and Play again go to `#game-title` (the end screen to its `h2`); "I can break it" to the first field; a field error to the first wrong field; a failed request to `#game-error`; a result or a miss to `#game-outcome`; the restart question to `restart-no`, and its "No" back to `start-over`; "Change my bet" to `bet-true`. Focus is set after Leptos has drawn the change.
  - **The quiet 400 ms** after any change that moves focus; buttons and the form's submit ignore presses inside it.
  - **One request at a time,** given up with an `AbortController` after 30 000 ms; `final: true` on the third try; a try is counted only when a reply came; the two failure sentences as today, the 429 one separate.
  - **Storage** in `try`-like form throughout: a browser that throws on `sessionStorage` or `localStorage` plays to the end with no best score.
  - **"not shown"** for a value the reply lacks; numbers in today's order, AnTT's first after three misses.
  - While waiting, the line "Asking the referee… The first answer in a while can take a few seconds." with `role="status"`, as today. (Task 5 replaces it.)
  - `POST /api/warm` once, on start, ignoring its result.
  - Everything from the referee is a text node.

- [ ] **Step 4: Run the tests.**
  Run: `cd demo/site && (cd game && cargo test) && ./build.sh && npm run test:e2e`
  Expected: `cargo test` 30 passed; `# pass 13`, `# fail 0`.

- [ ] **Step 5: Update the scripts.** `package.json`'s `test:unit` stays (`node --test test/*.test.mjs`, now the build guards alone). CI needs no change beyond Task 2's.

- [ ] **Step 6: Commit:** "Proof or Bust, rewritten in Rust with Leptos".

---

### Task 4: The stage, and what is around a round

**Files:**
- Create: `demo/site/arcade.css`
- Modify: `demo/site/style.css` (the `.game` block goes), `demo/site/build.mjs` (copy `arcade.css`; link it from the game's page only), `demo/site/game/src/ui/*.rs`, `demo/site/test/e2e/game.e2e.mjs`

**Interfaces:**
- Consumes: `art::picture`, `rules::describe_track`, `rules::stars`.
- Produces, as markup inside the stage:
  - `.picture[data-picture="<name>"][aria-hidden="true"]` beside `#game-title`, outside the `h2`;
  - `.track[role="img"][aria-label=<describe_track(…)>]` above the round, holding one `.bar[data-state]` per round, `green | yellow | red | now | todo`;
  - `.gain[aria-hidden="true"]` (for example `+200`) as a sibling of `#game-score`, never inside it, present only on a result that scored;
  - `.flame[aria-hidden="true"][data-size="small"|"large"]` beside the streak: absent below a streak of 3, `small` from 3, `large` from 5;
  - on the end screen, `.badge[aria-hidden="true"][data-stars="1"…"5"]`, and each square of `.squares` in its own `span` with a rising `--i` for its delay;
  - on the rules card, `.hops[aria-hidden="true"]`: 3 − 5 as hops along a line that stops at 0.
- Produces: `arcade.css`, in which every animation and transition lives inside `@media (prefers-reduced-motion: no-preference)`.

- [ ] **Step 1: Write the failing scenario,** `every round has its picture, and the track follows the game`: play all ten rounds right (as the perfect-game scenario does); in each round, before betting, `.picture` has `data-picture` equal to the round's `picture` in `rounds.json` and contains an `svg`, and the bars' states are `green` × (rounds done), then `now`, then `todo` × (the rest); after round 2's result, `.gain` reads `+200` and `#game-score` still reads 300; after the third right bet `.flame` has `data-size="small"`, after the fifth `large`; the track's `aria-label` in round 3 is `Round 1: right. Round 2: right. Round 3: playing now. 7 rounds to go.`; on the end screen `.badge` has `data-stars="5"`. A second scenario, `the stage is dark and readable`: the computed background colour of `.stage` is `rgb(10, 12, 28)` with the page in light mode and in dark mode, and `:focus-visible` on `[data-action="start"]` has an outline that is not `none`.

- [ ] **Step 2: Run it to see it fail.**
  Run: `cd demo/site && npm run test:e2e 2>&1 | tail -40`
  Expected: the two new scenarios fail, the first on a missing `.picture`; the other thirteen pass.

- [ ] **Step 3: Build it.** The look follows the mockup's first column and the spec's "The stage" and "Around the round": the turning gradient border (`@property --angle`), the console typeface (`ui-monospace`) for headings and the status line, glowing bet buttons (cyan, pink), the count-up as a CSS counter driven by `@property --score` and drawn over `#game-score`'s own text, the rising `.gain`, squares that pop in one at a time. Rounds morph with `document.startViewTransition` where it exists (300 ms; the title, the picture and the claim card each have a `view-transition-name`), and swap plainly elsewhere and under reduced motion.

- [ ] **Step 4: Run the tests.**
  Run: `cd demo/site && ./build.sh && npm run test:e2e 2>&1 | tail -30`
  Expected: `# pass 15`, `# fail 0`.

- [ ] **Step 5: Commit:** "The arcade stage: pictures, a progress track, a moving score".

---

### Task 5: The verdict, and what the referee did

**Files:**
- Modify: `demo/site/game/src/ui/*.rs`, `demo/site/arcade.css`, `demo/site/test/e2e/game.e2e.mjs`

**Interfaces:**
- Consumes: `story::story`, `story::Outcome`.
- Produces, as markup:
  - `.stamp[aria-hidden="true"][data-stamp="<the stamp's words>"]`, a sibling just before `#game-outcome`, on a result and not on a miss;
  - on the claim card (`.claim`): `data-mark="crack"` or `"shield"` on a result, with the drawing inside it `aria-hidden`; class `shake` when `wrong_bet`; on a miss, class `shake` on `.fields`;
  - `ol.strip` straight after `#game-outcome` on a result or a miss, with three items: `#strip-bet` (label `Your bet`, then `Always true` or `I can break it`), `#strip-did` (label `What AnTT did`, a `.numberline[aria-hidden="true"][data-line]`, then the words), `#strip-verdict` (label `The verdict`, then the words; class `dim` for a miss);
  - while a request runs: the same strip in place of today's waiting line, with `#strip-did` holding `data-line="checking"`, `role="status"` and the word `Checking…`, and an empty `#strip-verdict`.
- Changes: the result line is the title and the points only (`Proved! +100 points`, `Busted! No points`). The miss line is as today. The numbers, the why and "Show the real AnTT" stay under the strip, as today.

- [ ] **Step 1: Write the failing scenario,** `each outcome has its stamp, its mark and its strip`, with one table in the test, taken from `story.rs`'s table in Task 1 (stamp, mark, `data-line`, step 2's words, step 3's words), and these five plays plus the miss:
  - round 1, "Always true" → `proved`; round 1, a guess of its `safe` numbers → `not-broken`; round 2, "Always true" → `busted`; round 2, its `breaks[0]` → `broke-it`; round 2, `safe` once → `miss` (no `.stamp`, no `data-mark`, `#strip-verdict` reads `Not yet.` and has class `dim`); round 2, `safe` three times → `out-of-tries`.

  For each: `.stamp`'s `data-stamp`, `.claim`'s `data-mark`, `.numberline`'s `data-line`, the text of `#strip-bet`, `#strip-did` and `#strip-verdict`, that `#game-outcome` holds the title and the points and not step 2's words, and `tidy(page)`. Also: with the referee's reply held back by `page.route`, `#strip-did` reads `Checking…` and has `role="status"`. A second scenario, `with reduced motion the same words are there and nothing moves` (`reducedMotion: "reduce"`): after a `broke-it`, the same stamp, mark and strip words, and `document.getAnimations().filter((a) => a.playState === "running").length` is 0, on the round and on the result.

- [ ] **Step 2: Run it to see it fail.**
  Run: `cd demo/site && npm run test:e2e 2>&1 | tail -40`
  Expected: the two new scenarios fail, the first on a missing `.stamp`; fifteen pass.

- [ ] **Step 3: Build it.** The stamp lands with a spring easing (`linear()`), the crack draws itself along its path (`stroke-dashoffset`), the number line fills or stops as its `data-line` says. Dots are not placed by value. The strip's words are real text; every state has a word or a shape as well as a colour.

- [ ] **Step 4: Run the tests.**
  Run: `cd demo/site && ./build.sh && npm run test:e2e 2>&1 | tail -30`
  Expected: `# pass 17`, `# fail 0`.

- [ ] **Step 5: Commit:** "Verdicts that land, and a strip that shows what the referee did".

---

### Task 6: The effects layer

**Files:**
- Create: `demo/site/game/src/fx/grid.rs`, `src/fx/draw.rs`
- Modify: `demo/site/game/src/fx/mod.rs`, `src/lib.rs`, `src/ui/*.rs`, `demo/site/arcade.css`, `demo/site/test/e2e/game.e2e.mjs`

**Interfaces:**
- Consumes: `fx::sim::{Sim, Burst}`, `perf::{FrameWatch, IDLE_FRAME_MS}`, `story::Tone`.
- Produces, in `fx/mod.rs`:
  ```rust
  #[derive(Clone)] pub struct Fx { /* shared handle */ }
  impl Fx {
      pub fn start(stage: &web_sys::HtmlElement) -> Fx;        // adds the canvases, starts the loop
      pub fn pulse(&self, tone: Tone);                          // the grid's pulse: green for Good, pink for Bad, none for Mid
      pub fn burst(&self, kind: Burst, at: &web_sys::Element);  // from the centre of `at`
      pub fn set_readout(&self, on: bool);
  }
  ```
  The game calls: on a result, `pulse(tone)` and `burst(Sparks, stamp)`; with a crack, also `burst(Shards, claim)`; on the end screen, `burst(Confetti, badge)` once, when the rank is "Bug Hunter" or the score beats the best so far.
- Produces, on `div.stage`: `data-grid="shader" | "still"`, `data-motion="full" | "stepped" | "reduced"`, and `data-bursts`, the number of bursts started this visit (`"0"` at first).
- Produces: `canvas.fx-grid` behind the stage's content and `canvas.fx-over` above it, both `aria-hidden="true"` with `pointer-events: none`, and `#fx-readout[aria-hidden="true"]` in a corner of the stage, shown only while the readout is on, reading like `60 fps · 24 particles`.

The loop's rules:
- The grid is a WebGL 2 fragment shader: a floor of glowing lines running to a horizon, drifting towards the player, with a uniform for the pulse. Particles are drawn on the 2D canvas.
- Nothing is drawn while `document.hidden`, or while the stage is out of view (`IntersectionObserver`). The loop stops then and starts again after.
- Between verdicts the grid is drawn at most every `IDLE_FRAME_MS`. During a pulse or while particles live, every frame is drawn.
- Each frame's gap goes to `FrameWatch::frame`. When it returns true: `data-motion="stepped"`, the grid is drawn only during a pulse, and bursts use `count(true)`.
- Reduced motion (`matchMedia`, also when it changes mid-visit): `data-motion="reduced"`, the grid is drawn once, `burst` and `pulse` do nothing.
- No WebGL 2, or a `webglcontextlost` event: `data-grid="still"` and a CSS gradient in the palette's glows. Particles carry on, on the 2D canvas.
- Canvases are sized to the stage times `min(devicePixelRatio, 2)`, and again whenever the stage's size changes (`ResizeObserver`).

- [ ] **Step 1: Write the failing scenarios.**
  - `effects run, and stop for reduced motion`: by default `.stage` has `data-grid="shader"` and `data-motion="full"`, and after a `broke-it` its `data-bursts` reaches at least 2 (sparks and shards); "Next round" pressed 450 ms after the result still works. With `reducedMotion: "reduce"`: `data-motion="reduced"`, and `data-bursts` is still `"0"` one second after a `broke-it`.
  - `without WebGL the game plays`: an init script makes `HTMLCanvasElement.prototype.getContext` return `null` for `"webgl2"`; `.stage` has `data-grid="still"`, round 1 plays to `proved`, and `page.errors` is empty.
  - `losing the graphics context mid-round leaves the round playable`: start round 2, choose "I can break it", then in the page call `getExtension("WEBGL_lose_context").loseContext()` on `canvas.fx-grid`'s context; `data-grid` becomes `still`, the guess is checked and gives `broke-it`, and `page.errors` is empty.
  - `canvases are hidden from screen readers and from the pointer`: both have `aria-hidden="true"` and computed `pointer-events: none`, and their `width` is at most twice their CSS width with `deviceScaleFactor: 3`.

- [ ] **Step 2: Run them to see them fail.**
  Run: `cd demo/site && npm run test:e2e 2>&1 | tail -40`
  Expected: the four fail, the first on `data-grid` being absent; seventeen pass.

- [ ] **Step 3: Build the layer** to the rules above.

- [ ] **Step 4: Run the tests.**
  Run: `cd demo/site && (cd game && cargo test) && ./build.sh && npm run test:e2e 2>&1 | tail -30`
  Expected: `cargo test` passes; `# pass 21`, `# fail 0`.

- [ ] **Step 5: Commit:** "A neon grid on the graphics card, and sparks, shards and confetti".

---

### Task 7: On an iPhone

**Files:**
- Create: `demo/site/manifest.webmanifest`, `demo/site/icons/proof-or-bust.svg`, `icons/proof-or-bust-180.png`, `icons/proof-or-bust-512.png`, `demo/site/render-icons.mjs`
- Modify: `demo/site/arcade.css`, `demo/site/build.mjs` (the game page's head; the copied files), `demo/site/game/src/ui/*.rs`, `demo/site/test/e2e/game.e2e.mjs`, `demo/site/test/e2e/run.sh`, `demo/site/package.json`, `.github/workflows/demo.yml`

**Interfaces:**
- Consumes: the stage and its controls from Tasks 3 to 6.
- Produces: in the head of `game.html` only: `<link rel="manifest" href="/manifest.webmanifest">`, `<link rel="apple-touch-icon" href="/icons/proof-or-bust-180.png">`, `<meta name="apple-mobile-web-app-title" content="Proof or Bust">`, `<meta name="theme-color" content="#0a0c1c">`.
- Produces: `manifest.webmanifest` with `name` and `short_name` "Proof or Bust", `start_url` `/game`, `scope` `/`, `display` `standalone`, `background_color` and `theme_color` `#0a0c1c`, and the 180 and 512 icons.
- Produces: the end screen's `[data-action="copy"]` reads `Share result` and calls `navigator.share({ text })` where `navigator.share` exists; a share the player closes is not an error; any other failure copies, as today. Elsewhere it reads `Copy result`.

What the styles and markup must do, from the spec's "On an iPhone":
- Every `button`, `input`, `summary` and link-as-button in `#game` and `#game-built` has a box of at least 44 by 44 CSS px, with at least 8 px between neighbours. At phone width the two bet buttons share one row, each half the width.
- Inside the stage, sizes are in `rem` or `em`. On Apple devices (`@supports (font: -apple-system-body)`) the stage's text uses `font: -apple-system-body`, so it follows Dynamic Type. Body text is at least 17 px at the default size and nothing is under 11 px.
- Guess fields: `inputmode="numeric"`, `pattern="[0-9,]*"`, `enterkeyhint="go"`, `autocomplete="off"`, text of at least 16 px. On focus the field is scrolled into view (`scrollIntoView({ block: "center" })`), after the keyboard has had time to open.
- `touch-action: manipulation` on the stage's controls; a visible `:active` state; `-webkit-tap-highlight-color: transparent`; hover styles only inside `@media (hover: hover)`.

- [ ] **Step 1: Write the failing scenarios,** using Playwright's `devices["iPhone 14"]` (its viewport, touch, and browser name; the engine is still Chromium) and `page.tap`:
  - `on an iPhone, every control is big enough and a round can be tapped through`: on the rules card, on round 10 after "I can break it" (three fields), on a result, on the restart question and on the end screen, every visible `button, input, summary` in `#game` has a bounding box of at least 44 by 44; each guess field has `inputmode="numeric"` and a computed font size of at least 16 px; round 1 and round 2 are played by `tap` to `proved` and `broke-it`; `noSidewaysScroll` after each step.
  - `the largest text on the narrowest iPhone still fits`: viewport 320 by 568, `document.documentElement.style.fontSize = "135%"`; on round 10's three fields and on its result, no sideways scroll, and the 44 by 44 check holds.
  - `turning the phone mid-round keeps the round`: type a number in round 2's field, then `page.setViewportSize({ width: 844, height: 390 })`; the field still holds the number, there is no sideways scroll, `canvas.fx-over`'s CSS width equals the stage's, and the guess gives `broke-it`.
  - `the result can be shared`: with an init script defining `navigator.share` as a function that records its argument, the end screen's button reads `Share result` and passes text that starts with `Proof or Bust: 0 points`; without it, the button reads `Copy result`.
  - `the game can be added to the Home Screen`: `/manifest.webmanifest` answers 200 with `start_url` `/game` and `display` `standalone`; `/icons/proof-or-bust-180.png` answers 200 as `image/png`; the page's head holds the four tags.
  - `a short game plays in WebKit, Safari's engine`, skipped unless `WEBKIT=1`: launch `webkit` with `devices["iPhone 14"]`, and play round 1 to `proved` and round 2 to `broke-it` by `tap`, with `page.errors` empty and `.stage`'s `data-grid` either value.

- [ ] **Step 2: Run them to see them fail.**
  Run: `cd demo/site && npm run test:e2e 2>&1 | tail -50`
  Expected: the first five fail (the first on a control under 44 px or on the bet buttons' row; the manifest one on a 404); the WebKit one is skipped; twenty-one pass.

- [ ] **Step 3: Build it.** Draw the icon as an SVG (the stamp's shape on the stage's background, no text under 180 px); `render-icons.mjs` screenshots it with Playwright at 180 and 512 px, and the two PNGs are committed (`npm run icons`).

- [ ] **Step 4: Run the tests.**
  Run: `cd demo/site && ./build.sh && npm run test:e2e 2>&1 | tail -30`
  Expected: `# pass 26`, `# fail 0`, `# skipped 1`.

- [ ] **Step 5: WebKit in CI.** The step "Install a browser for the game's test" becomes `npx playwright install --with-deps chromium webkit`, and "Play the game in a browser" sets `WEBKIT: "1"`. Try `npx playwright install webkit` here too; if the download is refused, the WebKit scenario's first run is CI's, and its result is read there before the work is called done.

- [ ] **Step 6: Commit:** "Proof or Bust on an iPhone: touch targets, text size, the share sheet, Add to Home Screen".

---

### Task 8: Under the game, and the documents

**Files:**
- Modify: `demo/site/pages/game.md`, `demo/site/build.mjs`, `demo/site/style.css`, `demo/site/game/src/lib.rs`, `demo/site/test/e2e/game.e2e.mjs`, `demo/site/test/build.test.mjs`, `demo/site/README.md`, `demo/README.md`, `demo/game.md` if it describes the page's script

**Interfaces:**
- Consumes: `Fx::set_readout`; `gameSize` from Task 2.
- Produces: from `game()` in `build.mjs`, after the `#game` block, a panel in plain page markup (so it is there even if the game is not):
  ```html
  <details class="built" id="game-built"><summary>How this game is built</summary> … </details>
  ```
  with these sentences, the measured size filled in, and links to `https://github.com/and3rn3t/rattle/tree/main/demo/site/game` and to the rounds in `demo/game`:
  > This game is written in Rust with Leptos and compiled to WebAssembly: about N KB to download. The grid behind it is a shader running on your graphics card. The sparks are a small physics simulation, also in Rust. The referee is AnTT, a real proof checker, running on the server; nothing about a round's answer is in this page.

  and `<label><input type="checkbox" role="switch" id="fx-readout-switch"> Show frames per second and live particles</label>`. The game's start function listens to that switch, if it is there, and calls `set_readout`.
- Produces: in `pages/game.md`, "How the referee works" as three panels in place of its three bullets: a `div.panels` holding three `figure`s, each an inline `svg` (`aria-hidden="true"`, colours from the site's own CSS variables) with the bullet's sentence as its `figcaption`, unchanged: some dots on a line with a bug between two of them; the whole line filled; one dot with a label. The paragraphs before and after stay.

- [ ] **Step 1: Write the failing tests.** In `build.test.mjs`: `the built panel states the measured size`: the panel's markup for a size of 87 400 bytes contains `about 85 KB` and the repository link. In `game.e2e.mjs`: `the page explains itself under the game`: `#game-built` is closed at first and is not inside `#game`; opened, it contains `Leptos`, `WebAssembly` and a number followed by `KB`; its switch is at least 44 by 44; switching it on shows `#fx-readout` with text matching `/\d+ fps · \d+ particles/`, and off hides it; `.panels figure` counts three, each with an `svg` and a `figcaption`, and the first caption contains `A test can only try some numbers`; nothing scrolls sideways at 390 px.

- [ ] **Step 2: Run them to see them fail.**
  Run: `cd demo/site && npm run test:unit; npm run test:e2e 2>&1 | tail -30`
  Expected: one unit test and one scenario fail, on the missing panel.

- [ ] **Step 3: Build them.**

- [ ] **Step 4: Check the size.** Read the build's line `the game is N KB compressed`. If N is over 200, add the pinned `binaryen` package and run `wasm-opt -Oz` on `arcade_bg.wasm` in `game/build.sh`, and keep it only if the game still passes.

- [ ] **Step 5: The documents.** `demo/site/README.md`: how the game is built (the crate, `game/build.sh`, the Rust version, the size budget), how to run its tests (`cargo test`, `npm run test:unit`, `npm run test:e2e`, `WEBKIT=1`), and what to check by hand on a real iPhone. `demo/README.md`: one sentence that the game is written in Rust.

- [ ] **Step 6: Run the whole suite.**
  Run: `demo/game/check.sh && (cd demo/game && python3 -m unittest -q) && cd demo/site && (cd game && cargo test) && npm run test:unit && ./build.sh && ./container/test.sh && npm run test:e2e && npx cf build`
  Expected: ten `ok`; 11 Python tests; `cargo test` ok; the build guards pass; 25 container cases pass; `# pass 27`, `# fail 0`, `# skipped 1`; the Worker builds.

- [ ] **Step 7: Commit:** "Explain the referee in pictures, and say how the game is built".

---

## Before the review

- **By eye.** Take screenshots with Playwright of the rules card, a round, each of the five results, a miss, and the end screen, at 1100 px and as an iPhone 14, three times: effects on, reduced motion, and no WebGL. Look at each for text that is hard to read, a control that is cut off, or a picture that says something the words do not. Fix what is found, with a test where one can catch it.
- **The spec's anti-goals,** one by one, against the built game: say for each how it is met.

## After the review

Push, open the pull request, and read CI's run, the WebKit scenario's result first. After the pull request is merged: `npx cf deploy` from `demo/site`, then on the live site one round that holds and one that breaks, and the size of `/arcade/arcade_bg.wasm` as served. The owner checks a real iPhone: Safari and from the Home Screen, upright and turned, with larger text, and with Reduce Motion and Low Power Mode on.
