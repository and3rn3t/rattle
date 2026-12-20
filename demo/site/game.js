// Proof or Bust: the page at /game. The rounds' texts are in the page; every answer comes
// from /api/play, where the real AnTT referees. The rules for scoring are in game-core.js.
import { MAX_GUESS, describeSquares, parseGuess, rank, scoreRound, shareText } from "./game-core.js";

const rounds = JSON.parse(document.getElementById("game-data").textContent);
const root = document.getElementById("game");
const SAVED = "proof-or-bust"; // this game, in sessionStorage
const BEST = "proof-or-bust:best"; // the best score, in localStorage
const TRIES = 3;
const ANSWER_WITHIN_MS = 30_000; // how long to wait for the referee before giving up

const freshRound = () => ({ bet: null, tries: 0, fields: {}, miss: null, result: null });
const freshGame = () => ({ screen: "rules", index: 0, score: 0, streak: 0, squares: [], round: freshRound() });

let state = load();
let busy = false; // a request to the referee is running
let problem = null; // why the last request failed
let fieldErrors = {};
let askingRestart = false; // "Start over?" is showing
// After the screen changes, clicks are ignored until this time, so that the second tap of a
// double tap does not press whatever has just appeared under the finger.
let quietUntil = 0;
const QUIET_MS = 400;
const settled = () => performance.now() >= quietUntil;

function load() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SAVED));
    if (s && rounds[s.index] && s.round) return s;
  } catch {
    // Start again below.
  }
  return freshGame();
}

function save() {
  try {
    sessionStorage.setItem(SAVED, JSON.stringify(state));
  } catch {
    // A full or blocked store only costs the reload.
  }
}

// The best score. A browser can refuse storage; then there is no best score to show or keep.
function best() {
  try {
    return Number(localStorage.getItem(BEST)) || 0;
  } catch {
    return 0;
  }
}

function keepBest(score) {
  try {
    if (score > best()) localStorage.setItem(BEST, String(score));
  } catch {
    // Not kept.
  }
}

// --- Building the page ---------------------------------------------------------------------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === "data") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

const button = (action, label, fn, cls = "") =>
  h("button", { type: "button", class: cls, data: { action }, disabled: busy, on: { click: (ev) => settled() && fn(ev) } }, label);

// Draws the screen for the state. `focus` names what to focus on a screen that has changed.
function render(focus) {
  save();
  if (focus) quietUntil = performance.now() + QUIET_MS;
  const screen = { rules: rulesScreen, round: roundScreen, end: endScreen }[state.screen]();
  root.replaceChildren(...screen.filter(Boolean)); // a screen's list may hold null for a part it leaves out
  if (focus) root.querySelector(focus)?.focus();
}

function rulesScreen() {
  return [
    h("div", { class: "card-box" },
      h("h2", { tabindex: "-1" }, "Before you start"),
      h("p", {}, "Each round shows a rule from a game, and a claim about it. You bet:"),
      h("ul", {},
        h("li", {}, h("b", {}, "Always true"), ": no numbers at all can break the claim."),
        h("li", {}, h("b", {}, "I can break it"), `: then you type numbers that break it. You get ${TRIES} tries.`)),
      h("p", {}, "Two facts about numbers in these games:"),
      h("ul", {},
        h("li", {}, "Every number is a whole number, and the smallest is 0. There are no negative numbers."),
        h("li", {}, "Taking away stops at 0. So 3 − 5 is 0, not −2.")),
      h("p", {}, "Breaking a claim on your first try scores the most. Three right bets in a row start a streak bonus."),
      best() ? h("p", { class: "dim" }, `Your best score so far: ${best()}.`) : null,
      h("p", {}, button("start", "Start", start, "primary"))),
  ];
}

function statusBar() {
  return h("p", { class: "status" },
    h("span", { id: "game-round" }, `Round ${state.index + 1} of ${rounds.length}`),
    h("span", { id: "game-score" }, `Score ${state.score}`),
    h("span", {}, `Streak ${state.streak}`),
    best() ? h("span", { class: "dim" }, `Best ${best()}`) : null);
}

function roundScreen() {
  const rnd = rounds[state.index];
  const r = state.round;
  const parts = [
    statusBar(),
    h("h2", { tabindex: "-1", id: "game-title" }, rnd.title),
    h("p", {}, rnd.story),
    h("pre", { class: "code rule" }, rnd.code),
    h("p", { class: "claim" }, h("span", { class: "label" }, "The claim"), rnd.claim),
  ];
  if (r.result) return [...parts, ...reveal(rnd, r), startOver()];

  if (r.bet !== "break") {
    parts.push(h("div", { class: "bets" },
      button("bet-true", "Always true", () => referee(null), "primary"),
      button("bet-break", "I can break it", chooseBreak, "primary alt")));
  } else {
    if (r.miss) {
      const left = TRIES - r.tries;
      parts.push(h("p", { class: "outcome mid", id: "game-outcome", tabindex: "-1", data: { outcome: "miss", tries: r.tries } },
        h("b", {}, "It does break, but not with those numbers. "),
        `You tried ${describe(rnd, r.miss)}. ${left} ${left === 1 ? "try" : "tries"} left.`));
    }
    parts.push(guessForm(rnd, r));
  }
  if (busy) parts.push(h("p", { class: "dim", role: "status" }, "Asking the referee… The first answer in a while can take a few seconds."));
  if (problem) parts.push(h("p", { class: "outcome bad", id: "game-error", role: "alert", tabindex: "-1" }, problem));
  parts.push(startOver());
  return parts;
}

// "Start over", which asks before it throws the score away.
function startOver() {
  if (!askingRestart)
    return h("p", { class: "restart" },
      button("start-over", "Start over", () => { askingRestart = true; render('[data-action="restart-no"]'); }, "quiet"));
  return h("p", { class: "restart", role: "group", "aria-label": "Start over" },
    "Start over? You will lose this game's score. ",
    button("restart-yes", "Yes, start over", start),
    button("restart-no", "No, keep playing", () => { askingRestart = false; render('[data-action="start-over"]'); }));
}

function guessForm(rnd, r) {
  const fields = rnd.inputs.map((input) => {
    const id = `guess-${input.name}`;
    const error = fieldErrors[input.name];
    return h("div", { class: "field" },
      h("label", { for: id }, input.label),
      h("input", {
        id, type: "text", inputmode: "numeric", autocomplete: "off", size: "9", maxlength: "9",
        value: r.fields[input.name] ?? "", "aria-invalid": error ? "true" : null,
        "aria-describedby": error ? `${id}-error` : null,
        on: { input: (ev) => { r.fields[input.name] = ev.target.value; save(); } },
      }),
      error ? h("span", { class: "field-error", id: `${id}-error` }, error) : null);
  });
  return h("form", { class: "guess", novalidate: true, on: { submit: (ev) => { ev.preventDefault(); if (settled()) check(); } } },
    h("p", {}, "Type numbers that break the claim:"),
    h("div", { class: "fields" }, fields),
    h("p", { class: "actions" },
      h("button", { type: "submit", class: "primary", data: { action: "check" }, disabled: busy }, "Check it"),
      r.tries === 0 ? button("change-bet", "Change my bet", () => { r.bet = null; fieldErrors = {}; problem = null; render('[data-action="bet-true"]'); }) : null));
}

// "Health = 3, Damage = 5", from a list of numbers or from AnTT's values by name. AnTT prints
// a value for every input of the rounds here (demo/game/check.sh makes sure), so "not shown"
// is only for a reply that lacks one.
function describe(rnd, numbers) {
  return rnd.inputs
    .map((input, i) => {
      const n = Array.isArray(numbers) ? numbers[i] : numbers[input.name];
      return `${input.label} = ${n == null ? "not shown" : n}`;
    })
    .join(", ");
}

const OUTCOMES = {
  proved: ["good", "Proved!", "AnTT checked every possible input at once, and the claim always holds."],
  "not-broken": ["bad", "Not broken.", "Your numbers don't break it. Nothing does: AnTT proved the claim for every input."],
  busted: ["bad", "Busted!", "The claim is not always true. AnTT refused to prove it, and found numbers that break it."],
  "broke-it": ["good", "You broke it!", "AnTT worked the rule out with your numbers, and they break the claim."],
  "out-of-tries": ["mid", "Out of tries.", "You were right that it breaks, though. Here are numbers that do it."],
};

function reveal(rnd, r) {
  const res = r.result;
  const [cls, title, text] = OUTCOMES[res.outcome];
  const last = state.index === rounds.length - 1;
  const missed = res.outcome === "out-of-tries";
  const yours = res.guess ? h("p", {}, h("span", { class: "label" }, missed ? "Your last try" : "Your numbers"), describe(rnd, res.guess)) : null;
  const antts = res.values ? h("p", {}, h("span", { class: "label" }, "AnTT's numbers"), describe(rnd, res.values)) : null;
  // "Here are numbers that do it" is about AnTT's, so those come first after three misses.
  const numbers = missed ? [antts, yours] : [yours, antts];
  return [
    h("p", { class: `outcome ${cls}`, id: "game-outcome", tabindex: "-1", data: { outcome: res.outcome, tries: r.tries } },
      h("b", {}, `${title} `), text, " ",
      h("span", { class: "points" }, res.points ? `+${res.points} points` : "No points")),
    ...numbers,
    h("p", { class: "why" }, h("span", { class: "label" }, "Why"), res.why),
    h("details", {}, h("summary", {}, "Show the real AnTT"),
      h("p", { class: "dim" }, "This is the round's file. ", h("code", {}, "claim"), " is what the referee proved or refused.",
        res.guess ? " To check your numbers, it added a theorem at the end that says they break the claim." : null),
      h("pre", { class: "code" }, res.source)),
    h("p", { class: "actions" }, button("next", last ? "See your score" : "Next round", next, "primary")),
  ];
}

function endScreen() {
  const total = state.score;
  const record = best();
  const text = shareText(state.squares, total);
  return [
    h("div", { class: "card-box end" },
      h("h2", { tabindex: "-1" }, "Game over"),
      h("p", { class: "total", id: "game-total" }, `${total} points`),
      h("p", { class: "rank", id: "game-rank" }, rank(total)),
      h("p", { class: "squares", role: "img", "aria-label": describeSquares(state.squares) }, state.squares.join("")),
      h("p", { class: "dim" }, "🟩 right, 🟨 right bet but the numbers missed, 🟥 wrong bet. ",
        total >= record ? "That is your best score." : `Your best score is ${record}.`),
      h("p", { class: "actions" },
        button("copy", "Copy result", (ev) => copy(text, ev.target)),
        button("again", "Play again", start, "primary")),
      h("p", {}, "Every answer you saw was worked out by a real proof checker. ",
        h("a", { href: "/playground" }, "Write a proof yourself in the playground"), ", or ",
        h("a", { href: "/tour" }, "watch it catch a bug in a bank"), ".")),
  ];
}

// --- Playing -------------------------------------------------------------------------------

function start() {
  state = { ...freshGame(), screen: "round" };
  askingRestart = false;
  problem = null;
  fieldErrors = {};
  render("#game-title");
}

function chooseBreak() {
  state.round.bet = "break";
  problem = null;
  render(`#guess-${rounds[state.index].inputs[0].name}`);
}

// Reads the guess fields. Returns the numbers, or null after marking the fields that are wrong.
function readGuess(rnd) {
  fieldErrors = {};
  const numbers = rnd.inputs.map((input) => {
    const n = parseGuess(state.round.fields[input.name] ?? "");
    if (n === null) fieldErrors[input.name] = `A whole number from 0 to ${MAX_GUESS.toLocaleString("en")}`;
    return n;
  });
  return Object.keys(fieldErrors).length ? null : numbers;
}

function check() {
  if (busy) return;
  const rnd = rounds[state.index];
  const numbers = readGuess(rnd);
  if (!numbers) return render(`#guess-${rnd.inputs.find((i) => fieldErrors[i.name]).name}`);
  referee(numbers);
}

// Puts the bet, and the guess if there is one, to the referee, and scores the answer.
async function referee(guess) {
  if (busy) return;
  const rnd = rounds[state.index];
  const r = state.round;
  const bet = guess ? "break" : "true";
  busy = true;
  problem = null;
  render();
  let answer = null;
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), ANSWER_WITHIN_MS);
  try {
    const response = await fetch("/api/play", {
      method: "POST",
      signal: giveUp.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(guess ? { round: rnd.id, guess, final: r.tries + 1 >= TRIES } : { round: rnd.id }),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body && (body.claim === "proved" || body.claim === "broken")) answer = body;
    else if (response.status === 429) problem = "That was a lot of checks in a minute. Wait a moment, then try again.";
  } catch {
    // No answer, or none in time: the message below.
  }
  clearTimeout(timer);
  busy = false;
  if (!answer) {
    problem ??= "The referee didn't answer. Try again.";
    return render("#game-error");
  }

  r.bet = bet;
  if (guess) r.tries += 1;
  const holds = answer.claim === "proved";
  const broke = answer.guess === "right";
  if (guess && !holds && !broke && r.tries < TRIES) {
    r.miss = guess; // a miss with tries left: the round goes on
    return render("#game-outcome");
  }
  const scored = scoreRound({ holds, bet, tries: r.tries, broke, streak: state.streak });
  const outcome = holds ? (bet === "true" ? "proved" : "not-broken") : bet === "true" ? "busted" : broke ? "broke-it" : "out-of-tries";
  r.result = { outcome, points: scored.points, guess, values: answer.values, why: answer.why, source: answer.source };
  state.score += scored.points;
  state.streak = scored.streak;
  state.squares.push(scored.square);
  render("#game-outcome");
}

function next() {
  if (state.index === rounds.length - 1) {
    state.screen = "end";
    keepBest(state.score);
    return render("h2");
  }
  state.index += 1;
  state.round = freshRound();
  fieldErrors = {};
  askingRestart = false;
  problem = null;
  render("#game-title");
}

async function copy(text, el) {
  try {
    await navigator.clipboard.writeText(text);
    el.textContent = "Copied!";
  } catch {
    // No clipboard here: show the text to copy by hand.
    el.replaceWith(h("textarea", { readonly: true, rows: "3", class: "share", "aria-label": "Your result" }, text));
    root.querySelector(".share").select();
  }
}

render();
// Start a container while the player reads the rules, so the first answer is quick.
fetch("/api/warm", { method: "POST" }).catch(() => {});
