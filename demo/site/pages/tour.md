# Watch it run

This is the output of [`demo/tour.sh`](tour.sh), from a real run when this site was built. The tour has two parts. The first needs only AnTT. The second needs the `rattle` compiler, which takes more memory than the machine that builds this site has, so it lists programs to read instead.

## The program

The bank example, [`rattle/tests/first_programs/bank`](../rattle/tests/first_programs/bank/src/main.rt), moves money between two accounts, and refuses a payment that would overdraw. [`demo/ledger`](ledger/src/Ledger.antt) states what it does in AnTT, then proves two things about it:

1. **It runs.** AnTT evaluates the specification on the program's own inputs and gets the totals that the program prints.
2. **It is right for every input.** No payment, and no history of payments of any length, creates or destroys money.

{{file demo/ledger/src/Ledger.antt}}

`grind` and `omega` are tactics: they search for a proof, and AnTT's kernel checks what they find. `replay_keeps_total` is a proof by induction: the clause for a longer history calls the proof itself on the shorter one.

## The bug

[`demo/ledger-broken`](ledger-broken/src/Lib.antt) is the same bank, with the funds check left out. On natural numbers, subtraction stops at zero, so paying more than Ines has empties her account but still pays Tomas in full. Money appears from nowhere.

{{file demo/ledger-broken/src/Lib.antt}}

## Part 1: proofs, checked by AnTT

{{terminal 1}}

The correct ledger is accepted: every declaration is admitted, and none rejected. The broken one is refused, and the message says why, at `Lib.antt:20:29`:

- **The claim fails.** `total (pay_tomas c b) ≡ total b` doesn't follow.
- **For these values:** Ines has 0 cents (`b.ines` = `0`), Tomas has 2, and she pays 1 (`c` = `1`). She ends with 0, Tomas with 3, and the total grows from 2 to 3.

That is a counterexample: a specific input that breaks the claim. [Reading the output](READING_OUTPUT.md#a-counterexample) explains how to read one, and the [fifth exercise](exercises/README.md) asks you to find a bug from one.

## Part 2: Rattle programs, verified and run

{{terminal 2}}

With the compiler, this part builds those programs, which proves their contracts and their memory safety, then runs them. To try it, see [Run it yourself](README.md).
