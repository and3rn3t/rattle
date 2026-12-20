// The rules of Proof or Bust that need no page: scoring, ranks, and reading a guess.
// game.js uses these in the browser; test/game-core.test.mjs tests them with Node.

const BROKE_IT = [200, 150, 125]; // points for breaking a claim on the first, second, third try
const RIGHT_BET = 100;
const STREAK_FROM = 3; // a right bet that is the third in a row, or later, earns the bonus
const STREAK_BONUS = 25;
export const MAX_GUESS = 1_000_000;

const RANKS = [
  [1650, "Bug Hunter"],
  [1300, "Exploit Expert"],
  [900, "Glitch Finder"],
  [450, "Rookie Tester"],
  [0, "Button Masher"],
];

/**
 * Scores one finished round.
 * holds: whether AnTT proved the claim. bet: "true" (always true) or "break" (I can break it).
 * tries: how many guesses the player made (1 to 3). broke: whether one of them broke the claim.
 * streak: how many right bets in a row came before this round.
 * Returns the points, the new streak, and the round's square for the result row.
 */
export function scoreRound({ holds, bet, tries, broke, streak }) {
  const right = holds ? bet === "true" : bet === "break";
  if (!right) return { points: 0, streak: 0, square: "🟥" };
  const base = holds || !broke ? RIGHT_BET : BROKE_IT[tries - 1];
  const now = streak + 1;
  return {
    points: base + (now >= STREAK_FROM ? STREAK_BONUS : 0),
    streak: now,
    square: holds || broke ? "🟩" : "🟨",
  };
}

/** The title for a final score. */
export function rank(total) {
  return RANKS.find(([from]) => total >= from)[1];
}

/** The result as text to share. */
export function shareText(squares, total) {
  return `Proof or Bust: ${total} points (${rank(total)})\n${squares.join("")}\nhttps://rattle.andernet.dev/game`;
}

/**
 * A guess field's text as a whole number from 0 to MAX_GUESS, or null if it is not one.
 * Commas between the thousands are allowed: "1,000".
 */
export function parseGuess(text) {
  const t = text.trim();
  if (!/^(\d{1,7}|\d{1,3}(,\d{3}){1,2})$/.test(t)) return null;
  const n = Number(t.replaceAll(",", ""));
  return n <= MAX_GUESS ? n : null;
}

const SQUARE_NAMES = { "🟩": "right", "🟨": "right bet, but the numbers missed", "🟥": "wrong bet" };

/** The result row in words, for a screen reader. */
export function describeSquares(squares) {
  return squares.map((square, i) => `Round ${i + 1}: ${SQUARE_NAMES[square]}.`).join(" ");
}
