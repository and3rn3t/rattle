# Reading AnTT's output

AnTT says a lot, and most of it is bookkeeping. This page shows what to read first in each kind of message, using real output from [`demo/ledger`](ledger/src/Ledger.antt) and [the exercises](exercises/README.md). Long lines are cut with `…`.

The short version:

1. **The exit status is the verdict.** 0 means accepted, 1 refused, 2 a wrong call (such as a file outside any project), 3 a limit was reached before AnTT could decide.
2. **A message starts with where and what**: `file:line:column: Kind: in `declaration`:`.
3. **Then comes advice, often the exact text to write.** Read up to the first period before anything else.
4. **"The goal fails … at x = …"** gives values that break the claim. That is a counterexample: the claim is false, or AnTT lacks a fact.

## Accepted

```console
$ antt/target/release/antt check demo/ledger/src
demo/ledger/src/Ledger.antt: 16 declaration(s) admitted, 0 rejected, 0 with holes
demo/ledger/src/Lib.antt: 0 declaration(s) admitted, 0 rejected, 0 with holes
demo/ledger/antt-project.json: library `ledger`: 2 module(s), 16 declaration(s) admitted, 0 not, with 36 module(s) of its dependencies (36 elaborated); native code enabled (nat: …)
demo/ledger/antt-project.json: 1 library checked together: 2 module(s), 16 declaration(s) admitted, 0 not, in 1.30 s
```

There is one line for each file and two for the project. A declaration is anything with a name: a definition, a type or a theorem. **Admitted** means checked and accepted. A theorem is only admitted when its proof is complete, so "0 rejected, 0 with holes" with exit status 0 means every claim in the folder is proved.

The rest of the project lines says what the verdict trusts. `native code enabled (nat: …)` means numbers were computed by fast native code rather than by AnTT's kernel, as the project file asks with `"native-extensions": ["nat"]`.

## A hole: what is left to prove

A `?name` in place of a proof is a hole. With `--allow-holes`, AnTT accepts the rest of the file and prints the goal of each hole:

```console
$ antt/target/release/antt check --allow-holes demo/exercises/src/E2_Arithmetic.antt
demo/exercises/src/E2_Arithmetic.antt:26:42: goal ?c in `within_budget`
    spent : ℕ
    limit : ℕ
    budget : ℕ
    h1 : spent ≤ limit
    h2 : limit < budget
  ⊢ spent + 1 ≤ budget
```

Above the line `⊢` are the variables and hypotheses in scope: here, three numbers and two facts about them. Below it is what the proof has to show. Tactics such as `omega` and `grind` read the hypotheses, so this goal is `omega`.

Without `--allow-holes`, the same goals print, but the exit status is 1, since an unfinished proof proves nothing.

## A refusal

```console
$ antt/target/release/antt check demo/exercises/src/E1_Compute.antt
demo/exercises/src/E1_Compute.antt:22:9: TypeMismatch: in `price`: write the line `unfolding cents` under the signature, as its one such line: a trial run with it got past this refusal
  `cents` does not unfold here: if the body needs it, name it on an `unfolding` line under this declaration's signature (…)
  expected type `cents 12 50 ≡ 1250`, but this has type `cents 12 50 ≡ cents 12 50`
demo/exercises/src/E1_Compute.antt:21:5: note: a trial run of this declaration was admitted by the kernel. (in `price`)
  That run had the line `unfolding cents` under its signature.
  …
```

Read it in this order:

| Part | Here | Meaning |
|---|---|---|
| Where | `E1_Compute.antt:22:9` | Line 22, column 9: the `refl` that was refused |
| Kind | `TypeMismatch` | The kind of problem. The table below lists the common ones. |
| Declaration | in `price` | Which theorem or definition is refused |
| Advice | write the line `unfolding cents` … | What to do. Often you can paste it. |
| Details | expected type …, but this has type … | Why. Here `refl` proves `cents 12 50 ≡ cents 12 50`, since `cents` was not opened to compute 1250. |
| Note | a trial run … was admitted | AnTT tried its own advice and it worked. Nothing is changed until you write it. |

## A counterexample

When a tactic can't prove a goal, it looks for values that break it:

```console
$ antt/target/release/antt check demo/ledger-broken/src
demo/ledger-broken/src/Lib.antt:20:29: NoProofFound: in `pay_tomas_keeps_total`: change the statement, or bring in a hypothesis that rules out the values shown — `grind`: the goal does not follow.
  The hypotheses hold, and the goal fails, where it asks for `total (pay_tomas c b) ≡ total b`, at `b.ines - c` = `0`, `b.ines` = `0`, `c` = `1`, `b.tomas` = `2`
```

Put the values back into the claim: Ines has 0 cents and pays 1. On natural numbers `0 - 1` is `0`, so she loses nothing and Tomas gains 1 cent. The total grows from 2 to 3, so the claim is false and the code has a bug. A test would only find this if it happened to overdraw an account.

Values are also given for parts of the goal, such as `b.ines - c` = `0`. These help you work through the example by hand.

**A counterexample may be spurious.** It is a real one only when the tactic could see everything the goal depends on. If it could not, the message says so:

```
`grind` found no proof. It did not look into `withdraw`, so these may not break the goal: the goal fails, where it asks for `withdraw amount balance ≤ balance`, at `withdraw amount balance` = `1`, `balance` = `0`
```

Here `withdraw` was shut, so `grind` treated `withdraw amount balance` as an unknown number, and 1 is not really a possible result. The fix is to open it with `unfolding withdraw`, not to change the claim.

The same thing happens when an induction proof doesn't hand over its recursive call:

```
TacticRefused: in `total_doubled`: `omega`: the goal does not follow from what it read. All of that holds, and the goal fails, at `x` = 0, `total (doubled xs)` = 1, `total xs` = 0. …
```

`omega` sees `total (doubled xs)` and `total xs` as two unrelated numbers. The fact that links them is the induction hypothesis, `total_doubled xs`, so the proof is `omega (total_doubled xs)`.

## Common kinds

| Kind | Usually means | Look for |
|---|---|---|
| `Scope` | A name is not imported, or misspelled | The `use` line it suggests. `balance-price` without spaces is read as one name. |
| `TypeMismatch` | The proof proves something else than the claim | The two types it compares, and whether a definition needs `unfolding` |
| `NoProofFound`, `TacticRefused` | A tactic could not prove the goal | The values after "the goal fails … at". Is the claim false, or is a fact missing? |
| `ConstructorOfWrongType` at `refl` | `refl` is not imported | `from std.Path use refl` |
| `Parse`, `Layout` | The text is not valid AnTT | Fix this first. It hides every other error in the file. |
| `DependsOnUnadmitted` | It uses a theorem that was refused | Fix the theorem it names |
| `ResourceLimit` (exit status 3) | Checking took too many steps | Nothing wrong was found. The proof is too costly as written. |

[`skills/antt/SKILL.md`](../skills/antt/SKILL.md#common-errors) has a longer table, and [the primer's chapter on goals](../antt/docs/primer-goals.md) explains goals and messages in depth. [The glossary](GLOSSARY.md) defines the terms used here.

## What the cache line means

After a first run, file lines grow a clause like this one:

```
from the cache ON TRUST, neither elaborated nor checked again (--no-cache checks everything): 10 of 10 imported module(s) whole (1304 kernel item(s))
```

AnTT keeps the results of earlier checks in a cache, `~/.cache/antt` by default, and reuses them for files that didn't change. That is what makes the second run fast. It is safe for your own work. To get a verdict that rests on nothing but this run, such as for a proof that someone else sent you, add `--no-cache`. [`demo/tour.sh`](tour.sh) gives each run a fresh cache for the same reason.
