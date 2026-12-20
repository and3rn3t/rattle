# Proof or Bust

Ten rules from a video game, and a claim about each one. Decide whether the claim is **always true**, or find the numbers that **break it**. A real proof checker is the referee.

{{game}}

## How the referee works

The referee is [AnTT](GLOSSARY.md), the proof checker behind Rattle. Each round is a small file of real AnTT code, and your bet is checked the moment you make it:

- When a claim is **always true**, AnTT proves it for every possible input at once. A test can only try some numbers; a proof covers all of them.
- When a claim **breaks**, AnTT refuses to prove it, and prints numbers that break it. Those are the numbers you see after a round.
- When you type numbers, AnTT works out the rule with exactly those numbers, to see whether they break the claim.

Nothing about a round's answer is in this page. It comes from the checker after you bet, and each result has a "Show the real AnTT" link with the file that was checked. If you want to write proofs like these yourself, try the [playground](/playground).
