# AnTT exercises

Five short exercises in AnTT, the language of Rattle's contracts and proofs. They need only AnTT, which [`demo/setup.sh`](../setup.sh) builds in about 15 minutes, so they run almost anywhere, including a Claude Code cloud session. To try them without installing anything, use the website's [playground](https://rattle.andernet.dev/playground), which runs the same AnTT.

```sh
demo/exercises/check.sh      # which exercises are solved
demo/exercises/check.sh 2    # exercise 2 in full: what each hole has to prove, and any errors
```

Open a file in `src/`, replace each `?name` with a proof, and check again. A `?name` is a hole: AnTT prints what it has to prove there, the goal, below the facts you may use. [Reading AnTT's output](../READING_OUTPUT.md) explains each kind of message, and [the glossary](../GLOSSARY.md) explains terms like tactic and induction.

| # | File | You learn |
|---|---|---|
| 1 | [`E1_Compute.antt`](src/E1_Compute.antt) | A proof is a term. `refl` proves what computes, and definitions stay shut until a proof opens them. |
| 2 | [`E2_Arithmetic.antt`](src/E2_Arithmetic.antt) | `omega` proves arithmetic for all inputs, from the hypotheses in scope. |
| 3 | [`E3_Branches.antt`](src/E3_Branches.antt) | `grind` proves claims about code with branches, like a funds check. |
| 4 | [`E4_Induction.antt`](src/E4_Induction.antt) | A proof about lists of any length is a recursive function. |
| 5 | [`E5_FindTheBug.antt`](src/E5_FindTheBug.antt) | A refused proof prints values that break the claim. Use them to find a bug that tests miss. |

They build up to [`demo/ledger`](../ledger/src/Ledger.antt), which uses all of these at once. Reference answers are in [`solutions/`](solutions/src), and the [CI workflow](../../.github/workflows/demo.yml) checks that they are accepted.

## Hints

Try `check.sh N` first and read the first sentence of each message. It often says what to write.

<details>
<summary>Exercise 1</summary>

- 1a is `refl`.
- 1b: `refl` alone is refused, and the message says which line to add. An `unfolding cents` line goes between the signature and the clause, at the start of the line.
</details>

<details>
<summary>Exercise 2</summary>

- All three are `omega`. It reads `enough`, `short`, `h1` and `h2` by itself, so you don't have to name them.
- Try `refl` on 2a to see the difference. AnTT can't compute `balance - price` when `balance` and `price` are variables.
</details>

<details>
<summary>Exercise 3</summary>

- Each proof is `grind`, under an `unfolding withdraw` line.
- Without that line, `grind` treats `withdraw amount balance` as an unknown number, and AnTT prints values where the unknown breaks the claim. The message also says to add the line.
</details>

<details>
<summary>Exercise 4</summary>

- 4a: the `[]` case computes, so it is `refl`. In the `x ∷ xs` case, `total_doubled xs` is a proof of the claim for the shorter list. Hand it over: `omega (total_doubled xs)`.
- Without it, `omega` treats `total (doubled xs)` and `total xs` as two unrelated numbers, and prints values where they don't match.
- 4b: `join` looks at its first list, so split on `xs`. Write two clauses, `total_join [] ys = …` and `total_join (x ∷ xs) ys = …`, in place of the one with the hole.
</details>

<details>
<summary>Exercise 5</summary>

- AnTT prints `b.ines = 0` and `cents = 1`. Work through `pay_tomas 1` by hand on a bank where Ines has 0 cents: is the payment refused?
- The check should refuse a payment when Ines has fewer than `cents`. Compare the test in `pay_tomas` with that sentence.
</details>

## What to prove next

- In exercise 3, state and prove that two withdrawals take no more than the balance: `withdraw a (withdraw b n) ≤ n`.
- In exercise 4, define `count : List ℕ → ℕ`, the length of a list, and prove `total (doubled xs) ≡ total xs + total xs` without using exercise 4a.
- Add `pay_ines` to exercise 5, which moves money the other way, and prove that it keeps the total too. [`demo/ledger`](../ledger/src/Ledger.antt) does this and more.

To check a new claim, add it to the file and run `check.sh N` again. [The AnTT primer](../../antt/docs/primer.md) has the language, and the [AnTT skill](../../skills/antt/SKILL.md) has a summary of its syntax and tactics.
