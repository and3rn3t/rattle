# Proof or Bust: the arcade edition

## Intent

The game works, but it is all text: a card of rules, a rule and its claim, a line that says "Proved!" or "Busted!", and a row of squares at the end. The owner wants three things, in their words:

- **"More engaging for a teenager."** It should look and feel like a game: something to look at in each round, verdicts that land, a score that moves, an ending worth reaching.
- **"Explain the process better."** The first design named what a player should take away: a test tries some numbers, a proof covers all of them, and a checker that refuses a claim hands you the numbers that break it. Today that is three bullet points under the game. A player should see it happen, in the result of every round.
- **"Cutting edge style and animations", written in "an interesting front end framework that is rarely used, maybe WASM", with "cool tricks in the implementation to really wow the audience."** There are two audiences: players, who see only the effects, and developers who look at how it was made.

The owner chose the look (style A, "Arcade neon", from a mockup of three) and the framework (Leptos) in conversation. The mockup is [`2026-12-20-proof-or-bust-arcade-mockup.html`](2026-12-20-proof-or-bust-arcade-mockup.html), beside this file: its first column is the look to build, and the other two were not chosen. It is a throwaway picture of one moment, not code to reuse.

## What a player sees

The game sits in a **stage**: a dark panel with a glowing, slowly turning gradient border, in the page's main column. The stage is dark for every visitor; the rest of the page keeps the site's own light or dark style. Headings and the score line use a console typeface. Sentences a player has to read stay in the page's ordinary typeface.

The palette, from the mockup:

| Use | Colour |
|---|---|
| Stage background | `#0a0c1c`, with a violet glow (`#2b1055`) from one corner and a teal one (`#06324a`) from the other |
| Text | `#eef0ff` |
| Accent, "Always true", focus | cyan `#22d3ee` |
| "I can break it", wrong, refused | pink `#fb4d8a` |
| Right, proved | green `#4ade80` |
| Out of tries, a miss | yellow `#facc15` |
| Second accent, in gradients | violet `#a855f7` |
| Code | `#a5f3fc` on `#070914` |

### Behind and over the stage

- **A neon grid** fills the stage's background: a floor of glowing lines running to a horizon, drifting slowly towards the player. When a verdict lands it pulses once, green for a right bet and pink for a wrong one. The slow drift and the turning border are the only motion while a player is reading.
- **Sparks** fly off the stamp when it lands. When a claim is refused, **shards** break away from the crack in its card and fall. On the end screen, **confetti** falls once for the top rank or a new best score.
- **Rounds morph** into each other where the browser supports it: the title, the picture and the claim card slide and cross-fade to the next round's instead of cutting.

### Around the round

- **A picture per round.** A small glowing drawing beside the title: a star (XP), an arrow up (level up), a heart (health), a trophy (high score), a chest (loot), a price tag (coupon), a potion, two coins changing hands (trade), a speed dial (speed limit), a boss (final round). `rounds.json` names each round's picture.
- **A progress track.** Ten small bars above the round. Finished rounds are filled green, yellow or red, as on the end screen. The current round glows. "Round 3 of 10" stays as text.
- **Score and streak.** When points are won the score counts up, and "+200" rises from it. A flame appears beside the streak at three right bets in a row, which is when the bonus starts, and is larger from five.
- **Buttons** glow in the accent colours, cyan for "Always true" and pink for "I can break it", and brighten under a pointer or keyboard focus.

### The verdict

- **A stamp.** The result lands as a glowing stamp beside the result line: PROVED or BROKEN in green for a right bet, BUSTED or NOT BROKEN in pink for a wrong one, OUT OF TRIES in yellow. The words in the result line stay, so the stamp adds no information of its own.
- **The claim card reacts.** A claim that AnTT refused gets a crack drawn across its card. A claim that AnTT proved gets a shield with a tick. A wrong bet shakes the card once.
- **A miss** shakes the number fields once.

### What the referee did

This is the part that explains. Each result has a strip of three steps, top to bottom, straight under the result line:

```
 1  YOUR BET        "Always true"
 2  WHAT ANTT DID   ├━━━━━━━━━━━━━━━━━━━━━━┤
                    Checked every possible number at once. A test could only try some.
 3  THE VERDICT     The claim is always true.
```

The middle step has a number line that stands for every number a player could type. What is drawn on it depends on what happened:

| What happened | The line | Step 2's words | Step 3's words |
|---|---|---|---|
| Bet "always true", AnTT proved it | the whole line fills green | "AnTT checked every possible number at once. A test could only try some." | "The claim is always true." |
| Bet "always true", AnTT refused | the line fills until it stops at a pink dot | "The proof failed. AnTT found numbers that break the claim." | "The claim is not always true." |
| A guess that breaks the claim | one pink dot, the player's | "AnTT put your numbers into the rule. They break the claim." | "The claim is not always true." |
| A guess at a claim that holds | the player's dot, grey, on a line that fills green | "Your numbers don't break it, and AnTT proved that no numbers do." | "The claim is always true." |
| A miss, with tries left | the player's dot, grey | "AnTT put your numbers into the rule. They don't break the claim." | dimmed: "Not yet." |
| Out of tries | the player's last dot, grey, and a pink dot | "Your numbers don't break it. AnTT found numbers that do." | "The claim is not always true." |

Step 1 names the bet. While the page waits for the checker, step 2 pulses and says "Checking…", which replaces the line of text shown today.

The dots are not placed by value: the line is a picture of "all the numbers", and a round can have three inputs.

The strip takes over the explaining sentence that each result line has today, so nothing is said twice:

- **The result line** keeps its title and its points: "Proved! +100 points". After a miss it stays as it is today: "It does break, but not with those numbers. You tried XP = 99. 2 tries left."
- **The numbers stay where they are**, as lines of their own under the strip, with today's labels and order ("Your numbers", "AnTT's numbers", "Your last try"). The strip does not repeat them.
- **The "why" and "Show the real AnTT"** stay as they are, under the numbers.

### The rules card, the section under the game, and the end screen

- **The rules card** draws its second fact: 3 − 5 as hops to the left along a number line that stops at 0.
- **"How the referee works"**, under the game, becomes three small panels in place of its three bullets, with the same sentences as captions: a test tries some numbers (a few dots on a line, with a bug between two of them); a proof covers all of them (the whole line filled); a failed proof hands you the numbers (a dot with a label). These panels are outside the stage and follow the site's style.
- **The end screen** has a badge for the rank (one shape with one to five stars lit), squares that pop in one at a time, and the confetti.

### How this game is built

A closed-by-default panel under the stage, for the second audience. It says, in a few sentences: the game is written in Rust with Leptos and compiled to WebAssembly; the grid is a shader running on the visitor's graphics card; the sparks are a small physics simulation; the referee is AnTT, on the server, and nothing about an answer is in the page. It shows the size of the download, links to the source, and has a switch for a small readout in a corner of the stage: frames per second and the number of live particles.

### On an iPhone

Added after the design was approved, at the owner's request: "optimize it for iPhone usage, particularly using Apple HIG". The game stays a web page; this is what Apple's Human Interface Guidelines ask of it in Safari.

- **Touch targets.** Every button, field, switch and link a player has to press is at least 44 by 44 points, with space between neighbours. The two bet buttons sit side by side across the width, where a thumb reaches them.
- **Text size.** On an iPhone the stage follows the reader's text size setting (Dynamic Type). Body text is 17 points at the default setting and nothing is smaller than 11. The page can still be zoomed, and the layout holds at the largest ordinary text size.
- **Typeface.** The system's own: San Francisco for sentences and its monospaced cut for the console headings. No font is downloaded.
- **Typing a guess.** The number pad comes up, not the full keyboard. Safari does not zoom in when a field is focused. The return key checks the guess. The field being typed in stays in view above the keyboard.
- **Touch feedback.** A pressed button shows it at once. Nothing depends on hovering. A double tap does not zoom the page.
- **Sharing.** On a device with a share sheet, the end screen's button says "Share result" and opens it. Elsewhere it copies, as today.
- **Add to Home Screen.** The game can be added to the Home Screen with its own icon and name, and then opens full screen at the game. It still needs the network, because the referee is on the server.
- **Safe areas and turning the phone.** Nothing sits under the notch or the home indicator, and the game works in landscape.
- **Battery and the graphics card.** Canvases are drawn at no more than twice the screen's point size (an iPhone's screen has three pixels to a point). Low Power Mode halves Safari's frame rate; that is not a slow device, and the game does not step down for it. If Safari takes the graphics context away, as it does for a page in the background, the stage falls back to its still gradient and nothing breaks.
- **Reduce Motion** on the phone is the reduced-motion setting already in this design.

Safari gives a web page no way to make the phone vibrate, so there are no haptics.

## Goals, non-goals, anti-goals

**Goals**
- Every round has something to look at, and every verdict has a moment.
- A player who never reads the section under the game still sees the difference between a test and a proof, in the result of each round.
- A developer who opens the panel, or the repository, finds a game written in Rust end to end, with the tricks named.
- Everything the game does today still works: the rules, the scoring, three tries, the reload, the keyboard, a phone 390 px wide, a referee that fails.

**Non-goals**
- Running the proof checker in the browser. AnTT needs memory mapping, threads and helper processes that a browser does not give WebAssembly.
- Drawing the game's text and buttons on a canvas. They stay ordinary page elements.
- Rendering the game on the server first. The stage is drawn by the browser.
- Sound.
- Pictures that act out a rule with numbers, such as a health bar that drops. The page would have to work out results itself.
- Changing the checker, the Worker, the rounds' texts or the scoring.
- A native iPhone app, the App Store, or playing offline.
- Haptics.

**Anti-goals**
- **A picture that says something AnTT did not.** Every picture reacts to the checker's reply and to nothing else. The page still holds no answers.
- **A game that needs the effects to be playable.** Without a graphics card, with motion reduced, or on a slow phone, the same game is there with plainer looks.
- **Motion that cannot be turned off**, or that slows play. Nothing waits for an animation to finish.
- **Effects that make text hard to read.** Text sits on a solid or near-solid panel, never straight on the moving grid, and meets the usual contrast ratio of 4.5 to 1.
- **A drained battery.** Nothing is drawn while the tab is hidden or the stage is scrolled out of view, and the idle drift is drawn at no more than 30 frames a second.
- **Colour as the only signal.** Each state also has a word or a shape.

## Constraints

- **The browser test is the acceptance test.** `demo/site/test/e2e/game.e2e.mjs` passes against the new game with its eleven scenarios unchanged in what they check. So the page keeps its ids (`#game`, `#game-round`, `#game-score`, `#game-outcome` and the rest), its `data-action` and `data-outcome` values, its field ids, and its sentences where the test reads them. New checks are added to it (see Testing).
- **The referee's interface does not change:** `POST /api/play` with `{round, guess?, final?}`, and `/api/warm` when the page opens.
- **What is kept in the browser does not change:** the game in `sessionStorage` after every change, the best score in `localStorage`, both optional. A game in progress when the new version is deployed may be dropped; it must not break the page.
- **The page's data gains no answer.** A round's picture name is not one. The build's guard against answers stays, and also covers the compiled game.
- **Timing.** Each animation is at most 0.5 s, except the confetti and falling shards (about 1.2 s), and none blocks a click. The 0.4 s pause after a screen change, which stops a double tap from betting, stays.
- **Reduced motion** (`prefers-reduced-motion: reduce`): the grid is drawn once and stands still, there are no particles, no morphing and no shaking, and the score shows its final value at once. The stamp, the crack, the shield and the strip are still drawn.
- **A slow device.** The effects layer measures how long its frames take. If they average more than 40 ms over two seconds, it steps down once for the rest of the visit: the grid stands still between verdicts, and bursts have half the particles. The rule that decides this is a function of the measured times alone, so it can be unit tested.
- **No graphics card** (no WebGL 2): the stage has a still gradient in place of the grid. Particles are drawn only if a 2D canvas is enough for them; otherwise there are none.
- **If the game cannot start** (no WebAssembly, or the download fails), the stage says so in plain words and links to the playground and the tour. Without scripts, the existing note is shown.
- **Download.** The compiled game is at most 250 KB compressed (gzip). The build prints its size and stops above that. A throwaway check found a minimal Leptos page at 33 KB compressed, built in under a minute. Until the game is ready, the stage shows "Loading the game…".
- **Accessibility.** Canvases and decorative pictures are hidden from screen readers. The strip's words are real text. The progress track is described in words, as the end screen's squares are. Keyboard focus is visible on the dark stage.
- The picture of "every possible number" must not suggest that AnTT tries numbers one by one. Its words say "at once".

## Approaches

For the framework:

1. **Leptos: Rust compiled to WebAssembly, building ordinary page elements.** Chosen by the owner. It is rare on the wider web but mature, and it fits the project: Rattle is a Rust-like language and AnTT is written in Rust. Because it builds real page elements, keyboard play, screen readers and the browser test carry over. It costs a rewrite of the page's script (about 17 KB of JavaScript today), a larger download, and a Rust toolchain for anyone who changes the game.
2. **Rust and WebAssembly with no framework.** The smallest download, but much more hand-written code to do what a framework does, and it drops the "interesting framework" part of the request.
3. **A game engine that draws everything itself** (Bevy or similar). The most visual freedom, but text becomes pixels, so screen readers and keyboard play are lost; the download is ten megabytes or more; and the browser test would be rewritten. It works against a game a teenager can play on a phone.

For the look, the owner picked "Arcade neon" over "Bold and bouncy" (bright, rounded, follows the visitor's light or dark setting) and "Trading card" (a tilting card with ink stamps), from a mockup.

## Decided so far about how it is built

- **A Rust crate in `demo/site/game/`**, using Leptos in the browser only (its `csr` feature), built for `wasm32-unknown-unknown` and packaged with `wasm-bindgen --target web`. `build.sh` builds it and puts the output beside the pages. The crate's `Cargo.lock` is committed, and the crate pins a stable toolchain with the WebAssembly target.
- **It replaces `game.js` and `game-core.js`.** The scoring rules move to a Rust module with no page code in it, and their unit tests move to `cargo test`. The Node unit tests for them go.
- **The effects are a separate layer:** canvases inside the stage, behind and over the page elements, drawn from Rust. The grid is a WebGL 2 fragment shader. The particles are simulated in Rust.
- **Round changes use the View Transitions API** where the browser has it, and an ordinary swap elsewhere.
- **CI** installs the WebAssembly target and a pinned `wasm-bindgen`, runs the crate's tests, and builds the game as part of the site. The crate's build is cached between runs.
- The site's small test server serves `.wasm` files with the right type.

## Left to the builder

- The drawings, colours within the neon palette, sizes, timings and easing, within the limits above.
- How the crate is split into modules, and how the canvases are layered.
- Whether particles use the WebGL canvas or a 2D one.
- Whether a size optimiser (`wasm-opt`) is run, if the budget needs it.
- Whether the three panels under the game are written into the page's Markdown as SVG or drawn by the game.
- The wording of the strip's captions and the build panel may be tightened, as long as each sentence stays true in every case it can appear in.

## Testing

- **Rules.** The twelve unit tests of the scoring rules are ported to Rust and pass with `cargo test`, with a test of the step-down rule for slow devices.
- **The browser test** passes with its eleven scenarios. It gains checks that:
  - every round shows its picture, and the track's bars match the results so far;
  - each of the five outcomes shows its stamp word, its mark on the claim card, and its strip's words from the table above, and a miss shows its row;
  - with reduced motion set, no animation runs, no particle is drawn, and the same words are present;
  - with WebGL switched off, the game plays a round and shows its result;
  - when the game's download fails, the stage shows its plain message;
  - nothing scrolls sideways at 390 px;
  - as an iPhone (a phone's screen, touch, and its browser's name): every control is at least 44 by 44, a guess field asks for the number pad and has text of 16 px or more, a round can be played by tapping, and nothing scrolls sideways upright, in landscape, or with larger text.
- **Safari's engine.** In CI, one short game is also played in WebKit, the engine Safari is built on. This is the nearest thing to an iPhone that can be automated here; a real iPhone is checked by the owner.
- **The build** stops if a round names a picture that does not exist, if an answer is in the page or the compiled game, or if the download is over its budget.
- **By eye:** screenshots at desktop width and phone width, of the rules card, a round, each outcome and the end screen, with the effects on, with reduced motion, and without WebGL.
- **On the live site,** after deploying: one round that holds and one that breaks, as before.
