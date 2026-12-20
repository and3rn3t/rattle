# Rattle, by example

Rattle is a language like Rust whose programs come with proofs. You write a function's contract, what it assumes and what it guarantees, next to its code. Then the build proves that the code meets the contract for every possible input, not just the ones a test tries. It also proves that the program has no undefined behavior, with no proofs needed for much ordinary Rust.

The proofs are written in **AnTT**, a proof assistant similar to Lean or Agda, and AnTT checks every one. A program builds only if every proof is accepted.

This site is a tour of the [demo kit](https://github.com/and3rn3t/rattle/tree/main/demo) in the repository. Everything on it, including the checker's output, comes from the files there.

## Where to start

<div class="cards">

<a class="card" href="/game">
<strong>Play Proof or Bust</strong>
A ten-round puzzle game. Bet whether a claim about a game rule is always true, or find the numbers that break it. A real proof checker is the referee.
</a>

<a class="card" href="/tour">
<strong>Watch it run</strong>
AnTT proves that a bank's payments never create or destroy money, then refuses a version with a bug in it and prints the values that break it.
</a>

<a class="card" href="/how-it-works">
<strong>How it works</strong>
A diagram of how a crate becomes a verified executable, and which parts you have to trust.
</a>

<a class="card" href="/exercises">
<strong>Exercises</strong>
Five short proofs to write yourself, from computing a value to finding a bug from a counterexample.
</a>

<a class="card" href="/reading-output">
<strong>Reading the output</strong>
What to read first in each of AnTT's messages, and what the rest means.
</a>

<a class="card" href="/glossary">
<strong>Glossary</strong>
Contracts, goals, tactics, the trusted base and other terms, in plain words, compared with Rust, Java and JML where they match.
</a>

<a class="card" href="/try-it">
<strong>Run it yourself</strong>
Set up a checkout to check the proofs, do the exercises, and build verified programs.
</a>

</div>

## What a proof buys you

A test checks the inputs someone thought of. A proof covers all of them. In the tour, the bank example has the classic bug of skipping the funds check. A test suite passes it unless a test happens to overdraw, but AnTT refuses the proof and prints an overdraft that creates money.

A proof is only as good as its statement, and it rests on parts that are trusted rather than proved. [How it works](/how-it-works) says which parts those are and what a verified build promises.
