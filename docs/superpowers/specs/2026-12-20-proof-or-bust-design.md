# Proof or Bust: a puzzle game on the demo website

## Intent

Make the demo fun for someone who has never seen a proof. The playground asks visitors to write AnTT, which most people won't. The game asks only for a judgment and some numbers, and lets the real proof checker be the referee. It should be playable in a few minutes by a teenager, on a phone.

What a player should take away: a test tries some inputs, a proof covers all of them, and a proof checker that refuses a claim can hand you the exact inputs that break it.

## How a round plays

Each round is set in a video game's rules (coins, health, XP, loot), because those need no explaining.

1. The player reads a short rule in plain pseudo-code, and a claim about it in one plain sentence.
2. They choose **Always true** or **I can break it**.
3. If they chose to break it, they type a whole number for each input.
4. The real AnTT checks the claim, and the guess if there is one. The page shows the result:

| The claim | The player | They see | Points |
|---|---|---|---|
| holds | said always true | "Proved, for every possible input." | 100 |
| holds | tried to break it | "Your numbers don't break it. Nothing does: AnTT proved it." | 0 |
| breaks | said always true | "Busted." and the values AnTT found | 0 |
| breaks | gave values that break it | "You broke it!", and the values AnTT found, which may differ | 200, 150 or 125 |
| breaks | gave values that don't | "It does break, but not with those numbers." | up to 2 more tries, then 100 |

A player who says "I can break it" on a claim that breaks gets up to three tries at the values: 200 points on the first, 150 on the second, 125 on the third, and 100 if all three miss (the bet was still right). After the last try the page shows AnTT's values.

Every reveal ends with a two-sentence "why", written for a teenager, and a "Show the real AnTT" toggle with the file that was checked.

## The whole game

- **A rules card first**, with the two facts that every round relies on: numbers are whole and start at 0, and subtraction stops at 0 (3 − 5 is 0).
- **Ten rounds**, in a fixed order that gets harder. About half hold and half break, with no pattern to the order. Themes: an off-by-one comparison, subtraction stopping at 0, halving an odd number, a range whose ends are the wrong way round, and a final round with two players' coins, which is exercise 5's bug in a game's clothes.
- **Score and streak** at the top. Three right bets in a row or more add 25 points a round.
- **The end screen** has the score, a title for it (five ranks, from "Button Masher" to "Bug Hunter"), a row of coloured squares for the ten rounds, a button that copies the result as text to share, and links to play again and to the playground.
- **Nothing is stored on the server.** The best score stays in the browser's local storage.
- It is a new page, `/game`, called "Play" in the navigation, and the home page links to it first.

## Goals, non-goals, anti-goals

- **Goals.** A teenager can play with no instructions beyond the rules card. Every verdict a player sees comes from AnTT at that moment. It works on a phone and with a keyboard alone.
- **Non-goals, for now.** Choosing a fix for a broken rule; random or generated rounds; accounts and leaderboards; sound.
- **Anti-goals.** The game must never state a wrong answer, so nothing about a round's answer is hard-coded in the page. It must not need any AnTT syntax to play. It must not feel like a quiz with a lecture: the "why" stays at two sentences.

## How it is built

These are my calls; the owner handed over the how.

- **A round is one AnTT file** in `demo/game/rounds/`: the rule, a test `ok` of the claim on given inputs, and `claim : (inputs) → ok inputs ≡ true` proved by `grind`. AnTT accepts the file when the claim holds and refuses it with breaking values when it doesn't.
- **A guess is one more declaration**, added by the server: `guess : ok 6 5 ≡ false`, proved by `refl`. AnTT accepts it exactly when those values break the claim. A spike confirmed all three outcomes, in under a second.
- **`demo/game/rounds.json`** holds what the page shows for each round: the story, the pseudo-code, the claim, the inputs' names and labels, and the "why". It also holds what the tests need: whether the claim holds, values that break it, and values that don't.
- **The checker gets a `/play` route** (`container/server.py`): it takes a round's name and an optional list of numbers, each from 0 to 1,000,000, builds the file from the round baked into the image, and answers with whether the claim was proved, AnTT's breaking values as name and number pairs, and whether the guess was right. The page never sends AnTT text. The Worker passes `/api/play` to it under the same rate limit.
- **`demo/game/check.sh`** runs every round through AnTT and fails unless: the verdict matches `rounds.json`; the listed breaking values are judged right and the others wrong; and the values AnTT prints are themselves judged right. CI runs it, and the container test plays one round of each kind.
- **The pseudo-code is written by hand** beside each AnTT file, so the two could drift. The check above catches a drift that changes an answer; the "Show the real AnTT" toggle keeps the page honest about the rest.

## Approaches considered

1. **Bet, then break it (chosen).** No typing of code, quick rounds, and the checker's two best tricks (proving for all inputs, and printing breaking values) are the game itself.
2. **The exercises as levels**, with stars and a map. Rewarding, but it still needs AnTT syntax, which rules out most teenagers.
3. **Answers worked out in the browser** from a JavaScript copy of each rule, with no server. Free to run, but then the "proof checker" is a claim on a web page, and a wrong copy would teach something false.

## Left to the builder

The ten rounds' exact rules and wording; the look of the page within the site's existing style; the five rank names and their score bands; how AnTT's printed values are parsed.
