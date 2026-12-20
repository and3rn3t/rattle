# The demo website

A website made from the demo kit's own pages, served at <https://rattle.andernet.dev> by Cloudflare Workers. It adds no new claims: every page is a Markdown file under `demo/` (or `pages/` here), and "Watch it run" shows the real output of `demo/tour.sh`. Its playground sends an exercise to the real AnTT, which runs in [Cloudflare Containers](https://developers.cloudflare.com/containers/), and so does its game.

| Page | Made from |
|---|---|
| Home | [`pages/index.md`](pages/index.md) |
| Play | [`pages/game.md`](pages/game.md) and the game in [`game/`](game/), a Rust crate compiled to WebAssembly, with the rounds in [`../game/`](../game/) |
| Watch it run | [`pages/tour.md`](pages/tour.md), the ledger's files, and the tour's output |
| How it works | [`../HOW_IT_WORKS.md`](../HOW_IT_WORKS.md), with the diagram from [`pipeline.svg`](pipeline.svg) |
| Exercises | [`../exercises/README.md`](../exercises/README.md), then the exercise files and their solutions |
| Playground | [`pages/playground.md`](pages/playground.md) and [`playground.js`](playground.js), with the exercises and their solutions |
| Reading the output, Glossary, Run it yourself | [`../READING_OUTPUT.md`](../READING_OUTPUT.md), [`../GLOSSARY.md`](../GLOSSARY.md), [`../README.md`](../README.md) |

## Building it

```sh
demo/setup.sh          # once: builds AnTT, which the tour needs
demo/site/build.sh     # compiles the game, runs the tour, then writes the pages to
                       # demo/site/public/ and the checker's image context to
                       # demo/site/container/context/
demo/site/container/test.sh   # optional: builds the checker's image and tests it (needs Docker)
(cd demo/site/game && cargo test)     # optional: tests the game's rules
(cd demo/site && npm run test:unit)   # optional: tests the checks that stop the build
(cd demo/site && npm run test:e2e)    # optional: plays the game in a browser (needs Docker and a Chromium)
```

`build.sh` needs Node.js, and Rust for the game: [`game/build.sh`](game/build.sh) compiles it to WebAssembly, with the Rust version that [`game/rust-toolchain.toml`](game/rust-toolchain.toml) names. It stops on a link to a file that doesn't exist. Links to other files in the repository go to GitHub: to the repository that `origin` names, or `RATTLE_REPO` (owner/name), at `RATTLE_REF` (default `main`).

GitHub draws the Mermaid diagram in `HOW_IT_WORKS.md` itself, but the site shows a copy rendered ahead of time, in `pipeline.svg`. After changing the diagram, run `demo/site/render-diagram.sh`, which needs a Chrome or Chromium. The build refuses an SVG that is older than the diagram.

## The playground

A check goes from the page to the Worker, then to a container, and back:

| Part | File | What it does |
|---|---|---|
| The page | [`playground.js`](playground.js) | Sends `{exercise, source}` to `/api/check` and shows the verdict and AnTT's output. Edits stay in the browser's local storage. |
| The Worker | [`src/worker.ts`](src/worker.ts) | Runs only for `/api/*`; everything else is a static file. It limits each visitor to 20 checks a minute (90 for the game's rounds), then passes the check to one of two containers, through a Durable Object that starts the container when needed and stops it after 10 idle minutes. |
| The checker | [`container/server.py`](container/server.py), [`container/Dockerfile`](container/Dockerfile) | Writes the file into a fresh folder with the exercises' project, runs `antt check --allow-holes` on it with a 20-second limit, and answers with the verdict, the counts and the output. The image holds AnTT and its library, already checked, so a check takes well under a second. The container has no internet access and runs as an unprivileged user. |

[`container/prepare.sh`](container/prepare.sh) gathers the image's context (AnTT's binaries, its library and the exercises) and [`build.sh`](build.sh) runs it. To try the whole site on your machine, with Docker running, use `npx cf dev`.

The playground costs money to run, unlike the static pages: Containers need the [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/), and are billed for the time they run, beyond what the plan includes. With the 10-minute idle stop, a quiet day costs close to nothing.

## The game

Proof or Bust (`/game`) is ten rounds. Each round is one AnTT file in [`../game/rounds/`](../game/rounds/), with a test `ok` over the round's numbers and a theorem `claim` that says `ok` is true for all of them. Its texts and its expected answers are in [`../game/rounds.json`](../game/rounds.json).

| Part | File | What it does |
|---|---|---|
| The page | [`game/`](game/), loaded by [`game-boot.js`](game-boot.js) | Shows a round, sends `{round, guess}` to `/api/play`, and keeps the score. It is written in Rust with [Leptos](https://leptos.dev) and compiled to WebAssembly. The page holds each round's story, code and claim, and nothing about its answer: the build stops if an answer gets into the page or the compiled game. The scoring rules are in [`game/src/rules.rs`](game/src/rules.rs), tested with `cargo test`. |
| The referee | [`../game/play.py`](../game/play.py), used by [`container/server.py`](container/server.py) | Runs AnTT on the round's file. If AnTT proves `claim`, the claim always holds. If it refuses, the claim breaks, and AnTT prints numbers that break it. A guess is added to the file as one more theorem, which says `ok` is false for those numbers, so AnTT accepts it exactly when the guess breaks the claim. |

So the game never states an answer of its own. The "why" under a result is the one hand-written part, and [`../game/check.sh`](../game/check.sh) keeps it honest: it runs every round through AnTT and fails unless AnTT's verdict matches `holds`, every guess listed under `breaks` breaks the claim, none under `safe` does, and AnTT prints a value for every input when it refuses.

To add or change a round:

1. Read [`skills/antt/SKILL.md`](../../skills/antt/SKILL.md), then write `../game/rounds/ID.antt` like the others: an `abbrev ok` that returns a `Bool`, and a `claim` proved by `grind`.
2. Add its entry to `rounds.json`: the texts a player sees, the inputs in the order `ok` takes them, `holds`, some `breaks` and `safe` guesses, and a `why` of at most two sentences.
3. Run `demo/game/check.sh --round ID`, then `demo/game/check.sh` for all of them.

The game's scores assume ten rounds, so change the ranks in `game/src/rules.rs` if the number of rounds changes. The browser test names the scores of whole games, so change those when a round is added or its answer changes.

### How the game is built

The game is one Rust crate, [`game/`](game/). [`game/build.sh`](game/build.sh) compiles it to WebAssembly with the Rust version that [`game/rust-toolchain.toml`](game/rust-toolchain.toml) names, makes the JavaScript that loads it with `wasm-bindgen` (which it downloads once, into `game/.tools/`, and checks against a known checksum), and shrinks the result with `wasm-opt`. `build.sh` runs it, then copies the game to `public/arcade/`.

| Part | Where | What it does |
|---|---|---|
| The rules | [`rules.rs`](game/src/rules.rs), [`story.rs`](game/src/story.rs), [`perf.rs`](game/src/perf.rs), [`fx/sim.rs`](game/src/fx/sim.rs) | Scoring, what each outcome shows, when a device counts as slow, and the particles' physics. None of it touches the page, so `cargo test` covers it. |
| The page | [`ui/`](game/src/ui/), [`state.rs`](game/src/state.rs), [`api.rs`](game/src/api.rs) | Draws the stage with Leptos, keeps the game across a reload, and asks the referee. |
| The effects | [`fx/`](game/src/fx/) | Two canvases in the stage: a grid drawn by a WebGL 2 shader, and particles on a 2D canvas. They are decoration: the game never waits for them, they stop for reduced motion, and without WebGL the stage keeps a still background. |
| The looks | [`arcade.css`](arcade.css) | The stage's styles. Everything that moves is inside `prefers-reduced-motion: no-preference`. |

The build stops if the compiled game, compressed, is over 250 KB, if a round names a picture that is not in [`game/art/`](game/art/), or if an answer gets into the page or the compiled game. It prints the size (`the game is N KB compressed`), and the page's "How this game is built" panel shows the same number.

The game's page can be added to a phone's Home Screen: [`manifest.webmanifest`](manifest.webmanifest) names it, and the icons in [`icons/`](icons/) are drawn from [`icons/proof-or-bust.svg`](icons/proof-or-bust.svg) by `npm run icons`, which needs a Chromium. The PNGs are checked in.

### Testing the game

```sh
(cd demo/site/game && cargo test)     # the rules, without a browser
(cd demo/site && npm run test:unit)   # the build's guards
(cd demo/site && npm run test:e2e)    # whole games in a browser, after build.sh
```

[`test/e2e/`](test/e2e/) plays whole games in Chromium against the built pages and the checker's container, so every answer in it comes from AnTT: a perfect game, a game of wrong bets, misses, a referee that fails, the keyboard alone, reduced motion, no WebGL, and an iPhone's screen and touch. It needs Docker and Playwright's Chromium (`npx playwright install chromium`, or set `CHROMIUM` to the path of another one). With `WEBKIT=1` it also plays a short game in WebKit, Safari's engine (`npx playwright install --with-deps webkit`); the Demo workflow does. In it, [`serve.mjs`](test/e2e/serve.mjs) stands in for the Worker, so the Worker's own rules, such as the rate limits, are not covered.

### What to check on a real iPhone

The tests use an iPhone's screen size and touch, and WebKit on Linux. They cannot stand in for the phone itself. After a change to the stage, play a game on one, in Safari and from the Home Screen (Share, then Add to Home Screen), and look at these:

- Upright and on its side: nothing is cut off or scrolls sideways, and turning the phone mid-round keeps the typed numbers.
- A guess field brings up the number keys, the page does not zoom in on it, and the field stays in view above the keyboard.
- With a larger text size (Settings, Display & Brightness, Text Size), the stage's text grows and every button still fits.
- With Reduce Motion on (Settings, Accessibility, Motion), nothing moves and every word is still there.
- In Low Power Mode the grid still drifts: 30 frames a second is not a slow device. After the phone has been locked for a while, the round can still be finished.
- "Share result" on the end screen opens the share sheet, and closing the sheet changes nothing.
- A button looks pressed while a finger is on it.
- After "I can break it", the first field is ready to type in. If the number keys do not come up by themselves, one tap on the field brings them.
- With VoiceOver on, the score line is read once ("Score 100"), also while the number counts up.

And once in Safari on a Mac: the stage's text is as large there as in another browser. Only a touch device takes its text size from the system.

## Deploying it

The [Demo workflow](../../.github/workflows/demo.yml) builds the site on every pull request that touches `demo/`, tests the checker, plays the game in a browser, builds the Worker, and keeps the pages as an artifact named `demo-site`. On a push to `main`, it also deploys the site if the repository has a `CLOUDFLARE_API_TOKEN` secret. To set that up:

1. In the Cloudflare dashboard, create an API token from the **Edit Cloudflare Workers** template. Limit it to your account and to the `andernet.dev` zone. If a deploy is refused for the container, add the account's **Containers** edit permission to the token.
2. In the repository's settings on GitHub, add it as the Actions secret `CLOUDFLARE_API_TOKEN`. If the token can see more than one account, also add the Actions variable `CLOUDFLARE_ACCOUNT_ID`.

To deploy by hand instead:

```sh
demo/site/build.sh
cd demo/site
npx cf auth login      # add --no-browser on a remote machine
npx cf deploy          # needs Docker: it builds the checker's image and pushes it to Cloudflare
```

[`cloudflare.config.ts`](cloudflare.config.ts) names the Worker `rattle-demo`, gives it the custom domain `rattle.andernet.dev`, and declares the checker's container, its Durable Object and the two rate limits.
