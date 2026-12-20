# How Rattle works

This page follows one Rattle crate from its source to a running executable, and marks which steps you have to trust and which ones are checked. It summarizes [the compiler's README](../rattle/README.md#how-it-works) and [the threat model](../rattle/docs/THREAT_MODEL.md), which have the details. [The glossary](GLOSSARY.md) explains the terms.

```mermaid
flowchart TD
    code["<b>Your code</b><br/>src/*.rt"]
    contracts["<b>What you review</b><br/>contracts in src/*.rt,<br/>specs/, the lemmas<br/>they import, BUILD.bazel"]
    frontend["<b>Front end</b><br/>parses and type checks,<br/>reads the contracts,<br/>lowers to MIR"]
    mir["<b>MIR</b><br/>a simpler form<br/>of the program,<br/>with a formal semantics"]
    borrowck["<b>Borrow checker</b>"]
    generator["<b>Proof generator</b><br/>lists each function's goals,<br/>and writes its proof"]
    tactic["<b>Default tactic</b><br/>answers routine goals"]
    proofs["<b>Your proofs</b><br/>proofs/: invariants,<br/>answers to the rest"]
    antt["<b>AnTT</b><br/>kernel, elaborator, cache:<br/>checks each proof<br/>against its contract"]
    backend["<b>Verified backend</b><br/>its source is proved<br/>to preserve what<br/>the MIR does"]
    model["<b>Model of x86-64<br/>and Linux</b>"]
    exe["<b>Executable</b><br/>x86-64 Linux,<br/>without foreign code"]

    code --> frontend
    contracts --> frontend
    frontend --> mir
    mir --> borrowck --> generator
    generator -- goals --> tactic
    generator -- goals --> proofs
    tactic -- answers --> antt
    proofs -- answers --> antt
    generator -- proof --> antt
    mir --> backend
    antt -- "if accepted" --> backend
    model -. "its theorem is<br/>stated on" .- backend
    backend --> exe

    classDef review fill:#dbeafe,stroke:#1d4ed8,color:#0b1a3a
    classDef trusted fill:#fef3c7,stroke:#b45309,color:#3a2604
    classDef checked fill:#f3f4f6,stroke:#6b7280,color:#1f2937,stroke-dasharray:4 3
    classDef proved fill:#dcfce7,stroke:#15803d,color:#052e16
    class contracts review
    class frontend,mir,antt,model trusted
    class code,borrowck,generator,tactic,proofs checked
    class backend,exe proved
```

| Colour | Meaning | Boxes |
|---|---|---|
| Blue | **You review it.** A proof shows that the code meets its contracts, so the contracts have to say what you mean. The Bazel file can mark modules unproved or allow axioms, so read it too. | Contracts, `specs/`, the `lemmas/` they import, `BUILD.bazel` |
| Amber | **Trusted.** A bug here could make a false claim pass. | Front end, the definition of MIR, AnTT (its kernel, elaborator and cache), the machine model |
| Grey, dashed | **Not trusted to be correct.** AnTT checks what comes out, so a mistake here can only reject a good program or fail to prove one. Rattle does assume that the source is honest: it doesn't defend against hostile code, dependencies or build files. | Your code, your proofs, the borrow checker, the proof generator, the default tactic |
| Green | **Covered by the backend's theorem.** The backend's source is proved to produce code that does what the MIR does, for programs without foreign code. The theorem's statement is trusted, and so is the `rattle` binary that runs the backend (see below). | Backend, executable |

## The steps

1. **You write code, contracts and proofs.** Contracts (`requires`, `ensures`) sit on functions in `.rt` files and refer to definitions in `specs/`. Both are written in AnTT. Proofs go in `proofs/`, and you only write them for goals that the default tactic can't answer.
2. **The front end lowers the source to MIR.** MIR is a simpler form of the program with a formal semantics: a mathematical definition of what every instruction does. Every proof is about MIR, not about the source text. So the front end is trusted: if it lowered a function wrongly, or misread a contract, the proof would be about the wrong program. It is proven memory safe, apart from its calls into AnTT, but not proven correct, and it is known to [miscompile some programs silently](../rattle/docs/THREAT_MODEL_DETAILS.md#known-bugs-in-the-front-end). Those programs still verify, since the proof describes the MIR that the front end produced.
3. **The borrow checker and the proof generator turn each function into goals.** The borrow checker settles ownership as in Rust. The proof generator uses its answer to list the facts that still need a proof, such as that an index is in bounds, an addition doesn't overflow, or the result meets the `ensures`. It also writes a proof of the function that uses the answers to those goals. Neither is trusted: AnTT checks the proof they produce.
4. **Goals get answers.** The default tactic tries each goal, and `proofs/` answers the rest. The build prints every goal that is left, with the facts known at that point in the code, as `check.sh N` does for [the exercises](exercises/README.md).
5. **AnTT checks each function's proof.** Its kernel checks every term, but the elaborator, which turns proof text into terms, and the cache of earlier results are trusted too. The build fails unless every proof checks, apart from modules that the crate's Bazel file marks as unproved.
6. **The backend compiles MIR to an executable.** Its passes and code generators are written in Rattle and proved, so their output does what the MIR does, on a model of x86-64 and Linux. That theorem, `IsCompiledFrom`, is [stated here](../rattle/compiler/backend/refinement/README.md). It carries the contracts from MIR down to the running process, for programs without foreign code. The theorem's statement is part of the trusted base, and a build with `proved = False` has no theorem at all.

## What else is trusted

The diagram leaves out a few things that every verified build also relies on. [The threat model](../rattle/docs/THREAT_MODEL.md#what-is-trusted) lists them in full.

- **The `rattle` executable.** The backend's source is verified, but the binary you run is built by [a bootstrap](../rattle/bootstrap/README.md) that starts from AnTT and skips proofs. So the binary, and the bootstrap that built it, are trusted to act as the source does. The backend's proofs can be [rechecked with AnTT alone](../rattle/bootstrap/recheck/README.md), so that you don't have to trust the binary to check its own backend. A prebuilt compiler, which `demo/setup.sh --full` downloads when one is published, also trusts whoever built it.
- **The driver and the build.** The code that calls AnTT and writes the executable, and Bazel with its caches.
- **The standard library's contracts.** They are what rule out heap overflows, use after free and double frees.
- **Axioms.** A foreign function's contract becomes an axiom, and so does any classical axiom that a crate opts into. A verified build prints all of them. One false axiom voids every guarantee.

## What a verified build promises

If the trusted parts are correct, every run of a verified executable has no undefined behavior, for any input and any thread schedule, and meets `main`'s contract. There are three caveats:

- It may still abort when it runs out of stack, heap or threads, and nothing is promised about time or memory use.
- An executable that overflows its stack at once satisfies any contract, so you still have to run it to see that it makes progress.
- A program with foreign code is only verified down to MIR.

The threat model has [the exact statement](../rattle/docs/THREAT_MODEL.md#what-a-verified-build-guarantees).

## A comparison with Java

If you know Java, the closest analogy is the bytecode verifier. The JVM checks bytecode, not your `.java` source, so you trust `javac` to translate faithfully. Rattle's proofs are about MIR in the same way, so the front end has the role of `javac`. The difference is in what gets checked. The bytecode verifier checks types and stack discipline. Rattle proves memory safety and your contracts, and its backend's source is proved to emit machine code that does what the MIR does.
