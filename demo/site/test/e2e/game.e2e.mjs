// Plays Proof or Bust in Chromium, against the built pages and the real checker: run.sh starts
// both and runs this file. The expected answers come from demo/game/rounds.json, and AnTT
// gives the real ones, so a round whose page, referee and rounds.json disagree fails here.
//
// The scores below (1800, 1575 and so on) follow from the ten rounds as they are: four that
// hold and six that break. Change them with the rounds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE = process.env.GAME_URL ?? "http://127.0.0.1:18082";
const rounds = JSON.parse(readFileSync(new URL("../../../game/rounds.json", import.meta.url), "utf8"));
const N = rounds.length;

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
});
after(() => browser?.close());

/** Runs `body` with the game open in a new page, and closes the page after it. */
async function withGame(options, body) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1000 }, ...options });
  page.errors = [];
  page.plays = 0; // requests to the referee
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
  page.on("request", (r) => r.url().endsWith("/api/play") && page.plays++);
  try {
    await page.goto(`${BASE}/game`);
    await body(page);
  } finally {
    await page.close();
  }
}

// The game ignores clicks for 0.4 s after the screen changes (so a double tap can't press what
// has just appeared), so a click here waits first, as a person does.
const PAUSE = 450;
const act = async (page, action) => {
  await page.waitForTimeout(PAUSE);
  await page.click(`[data-action="${action}"]`);
};
const outcome = async (page) => {
  await page.waitForSelector("#game-outcome", { timeout: 60_000 });
  return page.getAttribute("#game-outcome", "data-outcome");
};
const text = (page, selector = "#game") => page.textContent(selector);
const score = async (page) => Number((await text(page, "#game-score")).replace(/\D/g, ""));
const roundShown = async (page, n) => (await text(page, "#game-round")).includes(`${n} of ${N}`);
const focused = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset.action);
// Whether the game shows only what it built on purpose: no stray text such as "null".
const tidy = (page) =>
  page.evaluate(() => {
    const game = document.querySelector("#game");
    return [...game.childNodes].every((n) => n.nodeType === 1) && !/\bnull\b|\bundefined\b/.test(game.textContent);
  });
const noSidewaysScroll = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function guess(page, round, numbers) {
  for (const [i, input] of round.inputs.entries()) await page.fill(`#guess-${input.name}`, String(numbers[i]));
  await act(page, "check");
}

/** Plays a round with the right bet and, if it breaks, numbers that break it. */
async function playRight(page, round) {
  if (round.holds) await act(page, "bet-true");
  else {
    await act(page, "bet-break");
    await guess(page, round, round.breaks[0]);
  }
  return outcome(page);
}

test("a perfect game scores 1800, and the best score is kept", () =>
  withGame({}, async (page) => {
    assert.ok((await text(page)).includes("stops at 0"), "the rules card says that taking away stops at 0");
    await act(page, "start");
    for (const [n, round] of rounds.entries()) {
      assert.ok(await roundShown(page, n + 1), `round ${n + 1} is shown`);
      assert.equal(await playRight(page, round), round.holds ? "proved" : "broke-it", round.id);
      assert.ok(await tidy(page), `${round.id}: no stray text on the result`);
      assert.ok((await text(page)).includes(round.why), `${round.id}: the why is shown`);
      const note = await text(page, "#game details");
      assert.equal(note.includes("added a theorem"), !round.holds, `${round.id}: the note mentions a guess only if there was one`);
      await act(page, "next");
    }
    assert.ok((await text(page, "#game-total")).includes("1800"));
    assert.ok((await text(page, "#game-rank")).includes("Bug Hunter"));
    assert.ok((await text(page)).includes("🟩".repeat(N)), "ten green squares");
    assert.equal(await page.getAttribute(".squares", "role"), "img");
    assert.ok((await page.getAttribute(".squares", "aria-label")).startsWith("Round 1: right. Round 2: right."));
    assert.deepEqual(page.errors, [], "no errors in the console");

    await act(page, "again");
    assert.ok((await roundShown(page, 1)) && (await score(page)) === 0, "Play again starts at round 1 with 0");
    await page.reload();
    assert.ok((await text(page)).includes("1800"), "the best score is shown after a reload");
  }));

test("a game of wrong bets scores 0", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    for (const round of rounds) {
      if (round.holds) {
        await act(page, "bet-break");
        await guess(page, round, round.safe[0]);
      } else await act(page, "bet-true");
      assert.equal(await outcome(page), round.holds ? "not-broken" : "busted", round.id);
      assert.ok(await tidy(page), `${round.id}: no stray text on the result`);
      await act(page, "next");
    }
    assert.ok((await text(page, "#game-total")).trim().startsWith("0"));
    assert.ok((await text(page, "#game-rank")).includes("Button Masher"));
  }));

test("bad fields, misses, a double click and a reload", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    await act(page, "bet-true");
    await outcome(page);
    await act(page, "next"); // round 1: 100

    // Round 2 breaks. A field that is no whole number from 0 to 1,000,000 sends nothing.
    const r2 = rounds[1];
    await act(page, "bet-break");
    for (const bad of ["", "-1", "1.5", "abc", "1000001"]) {
      const before = page.plays;
      await guess(page, r2, [bad]);
      await page.waitForSelector(".field-error");
      assert.equal(page.plays, before, `a field with "${bad}" sends nothing`);
    }

    // A miss keeps the answer back and uses one try.
    let before = page.plays;
    await guess(page, r2, r2.safe[0]);
    assert.equal(await outcome(page), "miss");
    assert.equal(page.plays, before + 1, "one request for one check");
    assert.ok(!(await text(page)).includes(r2.why), "a miss does not show the why");
    assert.ok((await text(page)).includes("2 tries left"));

    // A reload returns to the same round, score and tries.
    await page.reload();
    assert.ok((await roundShown(page, 2)) && (await score(page)) === 100, "a reload keeps the round and the score");
    assert.ok((await text(page)).includes("2 tries left"), "and the tries");

    // A double click on "Check it" is one request and one score.
    before = page.plays;
    await page.fill(`#guess-${r2.inputs[0].name}`, String(r2.breaks[0][0]));
    await page.waitForTimeout(PAUSE);
    await page.dblclick('[data-action="check"]');
    await page.waitForSelector('#game-outcome:not([data-outcome="miss"])');
    assert.equal(await outcome(page), "broke-it");
    assert.equal(page.plays, before + 1, "a double click sends one request");
    assert.equal(await score(page), 250, "150 for the second try");
    await act(page, "next");

    // Round 3: three misses end the round, with AnTT's numbers.
    const r3 = rounds[2];
    await act(page, "bet-break");
    for (const [i, numbers] of r3.safe.slice(0, 3).entries()) {
      await guess(page, r3, numbers);
      await page.waitForFunction((tries) => document.querySelector("#game-outcome")?.dataset.tries === tries, String(i + 1));
    }
    assert.equal(await outcome(page), "out-of-tries");
    assert.equal(await score(page), 375, "100, and 25 for the third right bet in a row");
    const shown = await text(page);
    assert.ok(shown.includes(r3.why), "the why is shown once the tries are used");
    assert.ok(shown.indexOf("AnTT's numbers") < shown.indexOf("Your last try"), "AnTT's numbers come before the last try");
    assert.ok(await tidy(page));
    assert.deepEqual(page.errors, []);
  }));

test("a referee that fails or refuses leaves the round unscored and playable", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    await page.route("**/api/play", (route) => route.abort());
    await act(page, "bet-true");
    await page.waitForSelector("#game-error");
    assert.ok((await text(page, "#game-error")).includes("didn't answer"));
    assert.equal(await focused(page), "game-error", "focus moves to the message");
    assert.ok((await roundShown(page, 1)) && (await score(page)) === 0, "the round is not scored");
    await page.unroute("**/api/play");

    await page.route("**/api/play", (route) =>
      route.fulfill({ status: 429, contentType: "application/json", body: '{"error":"slow down"}' }));
    await act(page, "bet-true");
    await page.waitForSelector("#game-error");
    assert.equal(await score(page), 0, "a 429 is not scored either");
    await page.unroute("**/api/play");

    // "Change my bet" clears the message of a failed check.
    await page.route("**/api/play", (route) => route.abort());
    await act(page, "bet-break");
    await guess(page, rounds[0], rounds[0].safe[0]);
    await page.waitForSelector("#game-error");
    await act(page, "change-bet");
    assert.ok(!(await page.isVisible("#game-error")), "Change my bet clears the old message");
    await page.unroute("**/api/play");

    await act(page, "bet-true");
    assert.equal(await outcome(page), "proved", "the same round can be played once the referee is back");
    assert.equal(await score(page), 100);
  }));

test("a referee that never answers is given up on after about 30 seconds", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    await page.route("**/api/play", () => {}); // left without an answer
    await act(page, "bet-true");
    const began = Date.now();
    await page.waitForSelector("#game-error", { timeout: 45_000 });
    assert.ok(Date.now() - began > 20_000, "not before about 30 seconds");
    assert.equal(await score(page), 0);
  }));

test("the game can be played with the keyboard alone, and its page holds no answers", () =>
  withGame({}, async (page) => {
    const tabTo = async (action) => {
      for (let i = 0; i < 40 && (await focused(page)) !== action; i++) await page.keyboard.press("Tab");
      assert.equal(await focused(page), action, `Tab reaches "${action}"`);
      await page.waitForTimeout(PAUSE);
    };
    await tabTo("start");
    await page.keyboard.press("Enter");
    await tabTo("bet-true");
    await page.keyboard.press("Space");
    assert.equal(await outcome(page), "proved");
    assert.equal(await focused(page), "game-outcome", "focus moves to the result");

    const html = await (await page.request.get(`${BASE}/game`)).text();
    for (const round of rounds) assert.ok(!html.includes(round.why), `${round.id}: its why is not in the page`);
    assert.ok(!html.includes("claim :") && !html.includes('"holds"') && !html.includes('"breaks"'));
  }));

test("a phone in dark mode has no sideways scrolling", () =>
  withGame({ viewport: { width: 390, height: 800 }, colorScheme: "dark" }, async (page) => {
    assert.ok(await noSidewaysScroll(page), "on the rules card");
    await act(page, "start");
    for (const round of rounds.slice(0, -1)) {
      await playRight(page, round);
      assert.ok(await noSidewaysScroll(page), `on the result of ${round.id}`);
      await act(page, "next");
    }
    await act(page, "bet-break"); // the last round has three fields
    assert.ok(await noSidewaysScroll(page), "on the last round's fields");
  }));

test("a double tap on Start or Next places no bet", () =>
  withGame({ viewport: { width: 390, height: 800 } }, async (page) => {
    // The second tap lands where the next round's buttons appear.
    const doubleTap = async (action) => {
      const before = page.plays;
      await page.waitForTimeout(PAUSE);
      await page.dblclick(`[data-action="${action}"]`);
      await page.waitForTimeout(400);
      assert.equal(page.plays, before, `a double tap on "${action}" sends nothing`);
      assert.ok(!(await page.$("#game-outcome, form.guess, #game-error")), `and the new round is untouched after "${action}"`);
    };
    await doubleTap("start");
    for (const round of rounds.slice(0, -1)) {
      await playRight(page, round);
      await doubleTap("next");
    }
    assert.ok((await roundShown(page, N)) && (await score(page)) === 1575, "nine rounds, each scored once");
  }));

test("a browser that refuses storage can still play to the end", () =>
  withGame({}, async (page) => {
    await page.addInitScript(() => {
      for (const store of ["localStorage", "sessionStorage"])
        Object.defineProperty(window, store, {
          get() {
            throw new DOMException("Access is denied for this document.", "SecurityError");
          },
        });
    });
    await page.reload();
    await act(page, "start");
    for (const round of rounds) {
      await playRight(page, round);
      await act(page, "next");
    }
    assert.ok((await text(page, "#game-total")).includes("1800"));
  }));

test("a value that AnTT did not print is called not shown", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    await page.route("**/api/play", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ claim: "broken", values: { xp: null }, guess: null, why: "Because.", source: "x", ms: 1 }),
      }));
    await act(page, "bet-true");
    assert.equal(await outcome(page), "busted");
    const shown = await text(page);
    assert.ok(shown.includes("XP = not shown") && !shown.includes("any number"));
  }));

test("Start over asks first", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    await act(page, "bet-true");
    await outcome(page);
    await act(page, "next");
    await act(page, "start-over");
    await act(page, "restart-no");
    assert.ok((await roundShown(page, 2)) && (await score(page)) === 100, "No keeps the game");
    await act(page, "start-over");
    await act(page, "restart-yes");
    assert.ok((await roundShown(page, 1)) && (await score(page)) === 0, "Yes starts again at round 1 with 0");
  }));

test("a saved game from an older version starts a fresh game", () =>
  withGame({}, async (page) => {
    // What the game's first version, in JavaScript, kept: round 3 with one miss.
    const old = { screen: "round", index: 2, score: 300, streak: 2, squares: ["🟩", "🟩"], round: { bet: "break", tries: 1, fields: {}, miss: [99], result: null } };
    for (const saved of [JSON.stringify(old), "{", "null", '{"v":2,"game":{"index":99}}']) {
      await page.evaluate((s) => sessionStorage.setItem("proof-or-bust", s), saved);
      await page.reload();
      await page.waitForSelector('[data-action="start"]');
      assert.ok((await text(page)).includes("Before you start"), `the rules card is shown for ${saved}`);
    }
    assert.deepEqual(page.errors, [], "no errors in the console");
    await act(page, "start");
    assert.ok((await roundShown(page, 1)) && (await score(page)) === 0, "a game starts at round 1 with 0");
  }));

test("a game that cannot be downloaded says so", async () => {
  const page = await browser.newPage();
  try {
    await page.route("**/arcade_bg.wasm", (route) => route.abort());
    await page.goto(`${BASE}/game`);
    await page.waitForSelector("#game-failed");
    assert.ok((await text(page, "#game-failed")).includes("couldn't start"));
    for (const href of ["/playground", "/tour"]) assert.ok(await page.$(`#game-failed a[href="${href}"]`), `a link to ${href}`);
    assert.ok(await tidy(page));
    assert.ok(!(await page.$('[data-action="start"]')), "and there is no game to start");
  } finally {
    await page.close();
  }
});

// --- The arcade stage ----------------------------------------------------------------------

const bars = (page) => page.$$eval("#game .track .bar", (all) => all.map((bar) => bar.dataset.state));

test("every round has its picture, and the track follows the game", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    for (const [n, round] of rounds.entries()) {
      await page.waitForSelector(`#game .picture[data-picture="${round.picture}"]`); // the round's own picture, once it has morphed in
      assert.equal(await page.getAttribute("#game .picture", "aria-hidden"), "true");
      assert.ok(await page.$("#game .picture svg"), `${round.id}: the picture is drawn`);
      assert.ok(!(await page.$("#game-title .picture")), "the picture is not part of the title");
      const expected = [...Array(n).fill("green"), "now", ...Array(N - n - 1).fill("todo")];
      assert.deepEqual(await bars(page), expected, `${round.id}: the track before the bet`);
      assert.equal(await page.getAttribute("#game .track", "role"), "img");
      if (n === 2)
        assert.equal(await page.getAttribute("#game .track", "aria-label"), "Round 1: right. Round 2: right. Round 3: playing now. 7 rounds to go.");
      assert.ok(!(await page.$("#game .gain")), `${round.id}: no points shown before the bet`);

      await playRight(page, round);
      assert.deepEqual(await bars(page), [...Array(n + 1).fill("green"), ...Array(N - n - 1).fill("todo")], `${round.id}: the track on the result`);
      if (n === 1) {
        assert.equal(await text(page, "#game .gain"), "+200");
        assert.equal(await page.getAttribute("#game .gain", "aria-hidden"), "true");
        assert.equal(await score(page), 300, "the score's own text is the final score at once");
        assert.equal(await page.getAttribute("#game .track", "aria-label"), "Round 1: right. Round 2: right. 8 rounds to go.");
      }
      const flame = await page.$("#game .flame");
      const size = flame && (await flame.getAttribute("data-size"));
      assert.equal(size, n + 1 >= 5 ? "large" : n + 1 >= 3 ? "small" : null, `${round.id}: the flame after ${n + 1} right bets`);
      assert.ok(await tidy(page));
      await act(page, "next");
    }
    await page.waitForSelector("#game .badge");
    assert.equal(await page.getAttribute("#game .badge", "data-stars"), "5");
    assert.equal(await page.getAttribute("#game .badge", "aria-hidden"), "true");
    assert.equal(await page.$$eval("#game .squares span", (all) => all.length), N, "each square is its own element");
    assert.deepEqual(page.errors, []);
  }));

test("the stage is dark and readable", async () => {
  for (const colorScheme of ["light", "dark"])
    await withGame({ colorScheme }, async (page) => {
      await page.waitForSelector('[data-action="start"]');
      const stage = await page.$eval("#game .stage", (el) => getComputedStyle(el).backgroundColor);
      assert.equal(stage, "rgb(10, 12, 28)", `the stage in ${colorScheme} mode`);
      assert.ok(await page.$("#game .hops svg"), "the rules card draws 3 − 5");
      assert.equal(await page.getAttribute("#game .hops", "aria-hidden"), "true");
      await page.keyboard.press("Tab");
      for (let i = 0; i < 40 && (await focused(page)) !== "start"; i++) await page.keyboard.press("Tab");
      const outline = await page.$eval('[data-action="start"]', (el) => getComputedStyle(el).outlineStyle);
      assert.notEqual(outline, "none", "keyboard focus shows on the stage");
    });
});
