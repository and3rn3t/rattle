# Trying Rattle

This folder sets up a machine to try Rattle and walks you through what makes it useful. It holds no part of Rattle itself.

```sh
demo/setup.sh            # builds AnTT, the proof checker: about 15 minutes, 9 GiB of memory
demo/tour.sh             # checks the proofs below, and runs verified programs if the compiler is built
demo/exercises/check.sh  # five short AnTT exercises to solve yourself, with hints
demo/setup.sh --full     # also gets the rattle compiler: a prebuilt one if published, else a 4 to 6 hour bootstrap
```

New to Rattle? [How Rattle works](HOW_IT_WORKS.md) has a diagram of how a program becomes a verified executable, and of which parts you have to trust. [The glossary](GLOSSARY.md) explains the terms in plain words. These pages, with the tour's output, are also a website: <https://rattle.andernet.dev>, made by [`site/`](site/README.md). Its [playground](https://rattle.andernet.dev/playground) runs the AnTT exercises in your browser, with nothing to install, and its game, [Proof or Bust](https://rattle.andernet.dev/game), needs no AnTT at all: you bet whether a claim is always true, and AnTT referees. The game's rounds are in [`game/`](game/); the game itself is written in Rust and compiled to WebAssembly, in [`site/game/`](site/game/).

## Which machine to use

| What you want | Needs | Where |
|---|---|---|
| See proofs checked (part 1 of the tour) | x86-64 Linux with AVX2, 9 GiB, gcc | Almost anywhere, including a Claude Code cloud session |
| Compile and verify Rattle programs (part 2), with a prebuilt compiler | 16 GiB, Bazel | A workstation, or a GitHub Codespace from [`.devcontainer/`](../.devcontainer/devcontainer.json) |
| Bootstrap the compiler yourself | 32 GiB, ideally 12+ cores | A large workstation, or a Codespace from `.devcontainer/`, which asks for a 16-core, 32 GiB machine |

`anthropics/rattle` publishes no compiler binaries, so it has to be built from source by [the bootstrap](../rattle/bootstrap/README.md). Once built, `rattle/build/rattle` runs on other x86-64 Linux machines, since it is statically linked, so it only has to be built once for each version of the sources. `demo/setup.sh --full` first looks for one in this repository's [releases](https://github.com/and3rn3t/rattle/releases), and bootstraps only if none was built from exactly the same `rattle/`, `antt/` and `x86-model/`. A downloaded compiler is checked against its `SHA256SUMS`, which shows that it arrived whole, but you also trust whoever built it. To avoid that, use `demo/setup.sh --full --from-source`.

### Publishing a prebuilt compiler

Someone has to run the bootstrap once for each version of the sources. A Codespace from `.devcontainer/` is big enough:

1. Create a Codespace on this repository from the commit you want to publish, for example `main`. It builds AnTT when it starts.
2. Run `demo/setup.sh --full --from-source`. It takes 4 to 6 hours, and can be silent for an hour at a time.
3. Run `demo/release.sh --publish`. It checks that the compiler was bootstrapped from the commit you are on and is statically linked. Then it packages it with its licenses and publishes a GitHub release named after the sources' key from `demo/source-key.sh`.

`demo/release.sh` without `--publish` only writes the release to `rattle/build/release/`, so you can look at it first.

## What the tour shows

### 1. A proof covers every input, and a test covers one

[`ledger/src/Ledger.antt`](ledger/src/Ledger.antt) specifies the [bank example program](../rattle/tests/first_programs/bank/src/main.rt) in AnTT, the language of Rattle's contracts:

- **It runs**: `matches_the_program` evaluates the specification on the program's own inputs and gets the balances that the program prints in [`expected.txt`](../rattle/tests/first_programs/bank/expected.txt): 95.30, 55.20, total 150.50. This is a test.
- **It is right for all inputs**: `replay_keeps_total` proves that no history of payments, of any length and with any amounts, changes the total. No number of tests can show that.
- **It refuses what it should**: `overdraft_refused` and `payment_exact` say what happens on both sides of the funds check.

Most proofs are one word, `grind`, a tactic that does arithmetic and case splits. The one proof by induction has three lines, since tactics never do induction for you.

### 2. A bug is caught before anything runs

[`ledger-broken/src/Lib.antt`](ledger-broken/src/Lib.antt) has the classic bug: it skips the funds check. Subtraction on natural numbers stops at zero, so an overdraft quietly creates money. The same claim is now false, AnTT refuses it, and it prints the values that break it. A test suite passes this bug unless one of its tests happens to overdraw.

### 3. Real programs, verified as they are built (needs the compiler)

| Program | What its build proves |
|---|---|
| [`first_programs/bank`](../rattle/tests/first_programs/bank/src/main.rt), [`word_frequency`](../rattle/tests/first_programs/word_frequency/src/main.rt) | Ordinary Rust in the Rust dialect, with the one line `#![dialect(Rust)]` added. The build proves it has no undefined behavior, with no contract or proof written. |
| [`programs/separate/a`](../rattle/tests/programs/separate/a/src/lib.rt) | A function with an `ensures` contract and [a three-line proof](../rattle/tests/programs/separate/a/proofs/Lib.antt). |
| [`programs/cat`](../rattle/tests/programs/cat/src/main.rt) | A contract about IO: the output is exactly the input, which may never end. |
| [`programs/counter`](../rattle/tests/programs/counter/src/main.rt) | Threads that share a counter through a lock. |
| [`examples/zlib`](../rattle/examples/zlib/README.md), [`exprc`](../rattle/examples/exprc/README.md), [`ray_tracer`](../rattle/examples/ray_tracer/README.md) | Larger programs: a port of zlib, a small compiler and a ray tracer. |

[`first_programs/`](../rattle/tests/first_programs/README.md) has 26 such everyday programs, from tic-tac-toe to a settings parser.

## Is it practical?

Rattle lets you pay for assurance where you need it:

1. **Start from Rust.** Add `#![dialect(Rust)]` and the build proves memory safety, often with no work, as for every program in `first_programs/`.
2. **Add contracts where bugs are costly.** A `requires` or `ensures` on one function turns into goals, and the default tactic proves most of them. The rest take a short proof, like the ones in `ledger/`.
3. **Iterate quickly.** `rattle build --unproved` skips proofs, and `bazel run //PACKAGE:NAME.dev` rechecks only what changed.

The costs are real: Rattle runs only on x86-64 Linux, its [standard library is incomplete](../rattle/docs/GUIDE.md#what-is-missing), building the compiler takes hours, and AnTT is a research preview that is not maintained. [The threat model](../rattle/docs/THREAT_MODEL.md) lists what a verdict trusts.

## Things to try

- Work through [the exercises](exercises/README.md), from a one-word proof to finding a bug from a counterexample. When a message from AnTT is unclear, [Reading AnTT's output](READING_OUTPUT.md) explains it.
- Break a proof on purpose. In `ledger/src/Ledger.antt`, change `b.tomas + cents` to `b.tomas + cents + 1` in `pay_tomas`, then run `antt/target/release/antt check demo/ledger/src`. AnTT refuses `pay_tomas_keeps_total` with values that break it, and will not admit the two theorems that rest on it.
- Ask AnTT what a goal is. Replace the proof of `payment_exact` with `?goal` and run `antt check --allow-holes demo/ledger/src/Ledger.antt`.
- Read [the guide](../rattle/docs/GUIDE.md), then the [AnTT primer](../antt/docs/primer.md). If you use an agent, point it at [`skills/`](../skills).
