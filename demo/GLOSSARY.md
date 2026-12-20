# Glossary

The terms that come up in Rattle and AnTT, in plain words. Each entry links to where the term is defined in full. [How Rattle works](HOW_IT_WORKS.md) shows where each part fits.

Several entries compare a term to Java or Rust. Rattle's syntax and ownership come from Rust. Its contracts read much like those of JML, the Java Modeling Language. The difference is that Rattle proves its contracts on every build and won't produce a verified executable otherwise. JML contracts can be proved by separate tools such as OpenJML or KeY, but are often only checked as the program runs.

**Jump to:** [Rattle](#rattle) · [Proofs in Rattle](#proofs-in-rattle) · [AnTT](#antt) · [Trust](#trust)

## Rattle

| Term | Meaning |
|---|---|
| **Backend** | The part of the compiler that turns MIR into an x86-64 executable, through passes over MIR and a code generator. Its source is verified: [`IsCompiledFrom`](../rattle/compiler/backend/refinement/README.md) proves that the executable does what the MIR does, for programs without foreign code. The `rattle` binary that runs it is trusted to act as its source does. It has two presets, `dev` for fast builds and `O3` for fast code. See [the backend's README](../rattle/compiler/backend/README.md). |
| **Bootstrap** | How the `rattle` compiler, which is written in Rattle, gets built the first time. AnTT runs a small compiler written in AnTT, and that compiles the real compiler, which then rebuilds itself. It takes hours and 32 GiB of memory, so `demo/setup.sh --full` downloads a prebuilt compiler instead, when one was published for the same sources. See [Bootstrapping](../rattle/README.md#bootstrapping). |
| **Crate** | A library or program, as in Rust. Its code is in `src/`, the definitions that its contracts use are in `specs/`, its proofs are in `proofs/`, and its `BUILD.bazel` file declares it. See [Setting up a crate](../rattle/docs/GUIDE.md#setting-up-a-crate). |
| **Dialect** | A way for a crate to opt into different rules, like a Rust edition. The Rust dialect, from `#![dialect(Rust)]` or a `.rs` file, lets much ordinary Rust compile and be proved free of undefined behavior, often with no proofs written: overflows and out-of-bounds indices panic, as in Rust, instead of needing proofs. Some features are [still missing](../rattle/docs/GUIDE.md#what-is-missing). See [Starting without proofs](../rattle/docs/GUIDE.md#starting-without-proofs). |
| **Front end** | The part of the compiler that parses the source, resolves names, checks types, reads the contracts and lowers it all to MIR. It is trusted: proofs are about MIR, so a bug in lowering means a proof about the wrong program. Java's closest equivalent is `javac`: the JVM verifies bytecode, so you trust `javac` to translate faithfully. |
| **MIR** | The compiler's intermediate representation: a simpler form of the program, with a formal semantics that defines exactly what each instruction does. Every contract becomes a statement about MIR. Rust's compiler also has an IR called MIR. |
| **Panic** | Stopping the program on an error, as in Rust. In Rattle a panic aborts the program, and a contract can promise that a function never panics. |
| **Unsafe** | As in Rust, an `unsafe` block may use raw pointers. In Rattle it is verified along with everything else, and code that uses raw pointers needs [a proof by hand](../rattle/docs/BY_HAND.md), which is much more work. |

## Proofs in Rattle

| Term | Meaning |
|---|---|
| **Contract** | What a function assumes and what it guarantees, written on the function with `requires`, `ensures` and attributes such as `#[total]`. Callers rely on a function's contract, never on its body. See [Contracts](../rattle/docs/GUIDE.md#contracts). |
| **Default tactic** | A tactic that the build tries on every goal that you haven't answered yourself. A crate sets it in `proofs/Lib.antt`. It answers the routine goals, so you only write proofs for the rest. See [Proofs](../rattle/docs/GUIDE.md#proofs). |
| **`ensures`** | What a function guarantees if it returns: `ensures { result ≡ specs.larger x y }`. JML has the same keyword. Rattle proves it for every call that meets the `requires`, when you build. |
| **Ghost** | Something that exists only in contracts and proofs, and is never compiled into the program, such as a ghost field that states a type's invariant. JML's ghost fields are the same idea. |
| **Goal** | A fact that the compiler needs proved: an addition doesn't overflow, an index is in bounds, a loop keeps its invariant, a result meets its `ensures`. The build prints each open goal with the facts known at that point in the code. It is also called a proof obligation. For a goal in AnTT itself, see [Goal, in AnTT](#antt). |
| **Invariant** | For a loop, a fact that holds every time the loop starts another iteration. For a type, a fact that holds of every value of it. Loop invariants go in `proofs/Invariants.antt`. JML calls them `loop_invariant` and `invariant`. See [Invariants and models](../rattle/docs/GUIDE.md#invariants-and-models). |
| **Measure** | A number that decreases on every iteration of a loop, or every recursive call, and so proves that it ends. JML calls it `decreases` on a loop, and `measured_by` on a recursive method. |
| **Model** | The mathematical value that stands for a value of a type in contracts. A `Vec<T>`, for example, is a list in contracts. |
| **`requires`** | What a function assumes. Each verified caller has to prove it, and nothing checks it at run time: `requires { index < length self.now }`. JML has the same keyword. |
| **`specs/`** | A crate's folder of AnTT definitions that its contracts refer to, such as `larger` in `ensures { result ≡ specs.larger x y }`. You have to read these, along with the contracts, to know what a crate promises. |
| **`#[total]`** | A promise that a function doesn't panic and ends, provided no thread is starved. A system call may block, so total code does no IO. `#[never_panics]` promises only that it doesn't panic. A function with no such mark may panic or run forever, but still has no undefined behavior. |
| **`.dev` target** | `bazel run //PACKAGE:NAME.dev` rechecks only what changed, and prints the goals that are left. It is for working on proofs. Only a normal build gives a verdict. |
| **Verified build** | A build of a program in which every proof checks. Its executable gets the guarantees in [the threat model](../rattle/docs/THREAT_MODEL.md#what-a-verified-build-guarantees). A library can build with modules marked unproved, so only rely on its contracts from a verified program. A build with `proved = False`, or `rattle build --unproved`, skips proofs, and Rattle then promises nothing, even for safe code. |

## AnTT

| Term | Meaning |
|---|---|
| **Abbrev** | A definition marked `abbrev` unfolds everywhere, without an `unfolding` line. See Unfolding, below. |
| **Admitted** | Checked and accepted. A declaration with a hole is not admitted, unless you run with `--allow-holes`. [Reading AnTT's output](READING_OUTPUT.md#accepted) explains the summary lines. |
| **AnTT** | The proof assistant in which Rattle's contracts and proofs are written, and which checks every proof. It is a dependently typed language, similar to Agda or Lean. See [AnTT's README](../antt/README.md) and [the skill](../skills/antt/SKILL.md). |
| **Cache** | AnTT keeps the results of earlier checks, in `~/.cache/antt` by default, and reuses them for files that didn't change. `--no-cache` checks everything again. See [Reading AnTT's output](READING_OUTPUT.md#what-the-cache-line-means). |
| **Counterexample** | Values that break a claim, printed by `omega` and `grind` when they can't prove a goal, such as `` `b.ines` = `0`, `c` = `1` ``. It can be misleading if the tactic couldn't see inside a definition. See [Reading AnTT's output](READING_OUTPUT.md#a-counterexample). |
| **Declaration** | Anything with a name in a file: a definition, a type or a theorem. |
| **Elaborator** | The part of AnTT that turns the text you write into terms that the kernel can check, filling in what you left implicit and running tactics. Rattle trusts it along with the kernel, since a fault in it could change which statement is proved. |
| **Goal, in AnTT** | What a hole has to prove, printed below the line `⊢`. Above it are the variables and facts that you may use. See [Reading AnTT's output](READING_OUTPUT.md#a-hole-what-is-left-to-prove). |
| **Hole** | A `?name` that stands for a proof you haven't written yet. AnTT prints its goal. The exercises start with holes. See [the exercises](exercises/README.md). |
| **Induction** | Proving a claim for all lists, or all numbers, from the smaller cases. In AnTT it is a recursive function: the clause for `x ∷ xs` calls the proof itself on `xs`. No tactic does induction for you. See exercise 4. |
| **Kernel** | The small core of AnTT that checks every term that the elaborator and the tactics write. Rattle trusts it, along with the elaborator and the cache. |
| **ℕ (natural numbers)** | 0, 1, 2 and so on. On ℕ, subtraction stops at zero: `3 - 5` is `0`. That is why the broken ledger creates money. Rattle's unsigned integers (`u8` to `u64`, `usize`) are ℕ in contracts. |
| **`refl`** | The proof of `a ≡ a`. It proves `a ≡ b` whenever AnTT can compute `a` and `b` to the same value, such as `3 * 3 + 4 * 4 ≡ 25`. |
| **Tactic** | A term that searches for a proof, such as `omega` (arithmetic), `grind` (arithmetic, equations and cases) or `simp` (rewriting). In AnTT a tactic stands where a proof would go: `= grind`. Whatever proof it finds is checked by the kernel. See [the primer's tactics](../antt/docs/primer-tactics.md). |
| **Unfolding** | Definitions in AnTT stay shut, so proofs can't see their bodies unless they ask with a line like `unfolding cents` under the theorem's signature. This keeps proofs fast. AnTT's message tells you when a line is missing. See exercise 1. |
| **`≡`** | Equality, read "is equal to". `a ≡ b` is a type, and a proof of it is a term of that type. |

## Trust

| Term | Meaning |
|---|---|
| **Axiom** | A fact that is assumed without proof. A foreign function's contract becomes an axiom, and a crate may opt into classical axioms such as excluded middle. A verified build prints all of them, and one false axiom voids every guarantee. See [Axioms](../rattle/docs/GUIDE.md#axioms). |
| **Formal semantics** | A mathematical definition of what each construct of a language does. MIR has one, so statements about a program's behavior can be proved. |
| **Machine model** | A formal model of x86-64 processors and Linux, in Lean and AnTT, that the backend's theorem is stated against. It is trusted. Its Lean version is tested by running real programs, including Linux itself, and the AnTT version is assumed to match it. See [`x86-model/`](../x86-model/README.md). |
| **Threat model** | The page that says what a verified build guarantees, what you have to trust, and the known holes. See [the threat model](../rattle/docs/THREAT_MODEL.md). |
| **Trusted base** | The parts that have to be correct for a verified build's guarantees to hold. They include the front end, AnTT's kernel, elaborator and cache, the definitions of MIR and the program logic, the machine model, and the build. The borrow checker and the proof generator are not part of it, since AnTT checks what they produce. See [What is trusted](../rattle/docs/THREAT_MODEL.md#what-is-trusted). |
