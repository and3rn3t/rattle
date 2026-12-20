// Tests for the game's rules: npm run test:unit
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSquares, parseGuess, rank, scoreRound, shareText } from "../game-core.js";

const round = (o) => scoreRound({ tries: 1, broke: false, streak: 0, ...o });

test("a right 'always true' scores 100", () => {
  assert.deepEqual(round({ holds: true, bet: "true" }), { points: 100, streak: 1, square: "🟩" });
});

test("trying to break a claim that holds scores 0 and ends the streak", () => {
  assert.deepEqual(round({ holds: true, bet: "break", streak: 5 }), { points: 0, streak: 0, square: "🟥" });
});

test("'always true' on a claim that breaks scores 0 and ends the streak", () => {
  assert.deepEqual(round({ holds: false, bet: "true", streak: 5 }), { points: 0, streak: 0, square: "🟥" });
});

test("breaking a claim scores 200, 150 or 125 by the try", () => {
  const points = [1, 2, 3].map((tries) => round({ holds: false, bet: "break", broke: true, tries }).points);
  assert.deepEqual(points, [200, 150, 125]);
  assert.equal(round({ holds: false, bet: "break", broke: true }).square, "🟩");
});

test("three misses on a claim that breaks still score 100, with a yellow square", () => {
  assert.deepEqual(round({ holds: false, bet: "break", broke: false, tries: 3 }), { points: 100, streak: 1, square: "🟨" });
});

test("the third right bet in a row, and each one after, adds 25", () => {
  assert.deepEqual(round({ holds: true, bet: "true", streak: 2 }), { points: 125, streak: 3, square: "🟩" });
  assert.equal(round({ holds: false, bet: "break", broke: true, streak: 7 }).points, 225);
  assert.equal(round({ holds: true, bet: "true", streak: 1 }).points, 100);
});

test("a perfect game of four claims that hold and six that break scores 1800", () => {
  let total = 0;
  let streak = 0;
  for (const holds of [true, false, false, true, false, true, false, true, false, false]) {
    const r = scoreRound({ holds, bet: holds ? "true" : "break", tries: 1, broke: !holds, streak });
    total += r.points;
    streak = r.streak;
  }
  assert.equal(total, 1800);
});

test("ranks change at 450, 900, 1300 and 1650", () => {
  assert.deepEqual(
    [0, 449, 450, 899, 900, 1299, 1300, 1649, 1650, 1800].map(rank),
    ["Button Masher", "Button Masher", "Rookie Tester", "Rookie Tester", "Glitch Finder", "Glitch Finder",
      "Exploit Expert", "Exploit Expert", "Bug Hunter", "Bug Hunter"],
  );
});

test("a guess is a whole number from 0 to 1,000,000", () => {
  assert.deepEqual(
    ["", "-1", "1.5", "abc", "1000001", " 42 ", "0", "1000000", "1e3", "+5", "12 3"].map(parseGuess),
    [null, null, null, null, null, 42, 0, 1000000, null, null, null],
  );
});

test("the result to share has the score, the rank, the squares and the address", () => {
  assert.equal(
    shareText(["🟩", "🟥"], 100),
    "Proof or Bust: 100 points (Button Masher)\n🟩🟥\nhttps://rattle.andernet.dev/game",
  );
});

test("a guess may be typed with commas between the thousands", () => {
  assert.deepEqual(
    ["1,000", "1,000,000", "12,345", "1,00", ",5", "1,0000", "1,000,001", "1,,000"].map(parseGuess),
    [1000, 1000000, 12345, null, null, null, null, null],
  );
});

test("the squares are described in words for a screen reader", () => {
  assert.equal(
    describeSquares(["🟩", "🟨", "🟥"]),
    "Round 1: right. Round 2: right bet, but the numbers missed. Round 3: wrong bet.",
  );
});
