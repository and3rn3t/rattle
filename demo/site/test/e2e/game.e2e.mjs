// Plays Proof or Bust in Chromium, against the built pages and the real checker: run.sh starts
// both and runs this file. The expected answers come from demo/game/rounds.json, and AnTT
// gives the real ones, so a round whose page, referee and rounds.json disagree fails here.
//
// The scores below (1800, 1575 and so on) follow from the ten rounds as they are: four that
// hold and six that break. Change them with the rounds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, devices, webkit } from "playwright";

const BASE = process.env.GAME_URL ?? "http://127.0.0.1:18082";
const rounds = JSON.parse(readFileSync(new URL("../../../game/rounds.json", import.meta.url), "utf8"));
const N = rounds.length;

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
});
after(() => browser?.close());

// A page is loaded before its game is: the game is downloaded and started after the page.
// These wait until the game has drawn its first screen.
const started = (page) => page.waitForSelector("#game .screen");
const reload = async (page) => {
  await page.reload();
  await started(page);
};

/** Runs `body` with the game open in a new page, and closes the page after it. `init` is a
 *  function to run in the page before anything else; the other options are the page's. */
async function withGame({ init, ...options }, body) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1000 }, ...options });
  if (init) await page.addInitScript(init); // runs in the page before the game does
  page.errors = [];
  page.plays = 0; // requests to the referee
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
  page.on("request", (r) => r.url().endsWith("/api/play") && page.plays++);
  try {
    await page.goto(`${BASE}/game`);
    await started(page);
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
const text = (page, selector = "#game") => page.textContent(selector);
const outcome = async (page) => {
  // If no result comes, say what the game shows instead: that is what tells a slow referee
  // from a press that was lost.
  await page.waitForSelector("#game-outcome", { timeout: 60_000 }).catch(async (error) => {
    const shown = await text(page).catch(() => "(the page is gone)");
    throw new Error(`${error.message}\nrequests to the referee: ${page.plays}; the game shows: ${shown}`);
  });
  return page.getAttribute("#game-outcome", "data-outcome");
};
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
    await reload(page);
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
    await reload(page);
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
    await reload(page);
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
      await reload(page);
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

test("a game that breaks down in the middle of play says so", async () => {
  // What a browser does when compiled code stops: an error of this kind, which nothing catches,
  // from a press or a timer (an "error") or from something the game was waiting for (a
  // "rejection").
  for (const how of ["error", "rejection"])
    await withGame({}, async (page) => {
      await act(page, "start");
      // A mistake in some other script is not the game breaking down.
      await page.evaluate(() => setTimeout(() => { throw new Error("some other script"); }));
      await page.waitForTimeout(150);
      assert.ok(await page.$('[data-action="bet-true"]') && !(await page.$("#game-failed")), "another script's mistake leaves the game alone");
      await page.evaluate((how) => {
        const stopped = new WebAssembly.RuntimeError("unreachable");
        if (how === "error") setTimeout(() => { throw stopped; });
        else Promise.reject(stopped);
      }, how);
      await page.waitForSelector("#game-failed", { timeout: 5000 });
      assert.ok((await text(page, "#game-failed")).includes("stopped working"), `after an ${how}`);
      assert.ok(await page.$('#game-failed a[href="/game"]'), "a link that loads the game again");
      assert.ok(!(await page.$('[data-action="bet-true"]')), "and the dead game's buttons are gone");
    });
});

test("a browser that is slow to change the round does not swallow the next press", () =>
  withGame(
    {
      init: () => {
        // The round's texts change through a view transition. This browser starts it 300 ms late.
        document.startViewTransition = (change) => {
          const done = new Promise((r) => setTimeout(r, 300)).then(change);
          return { ready: done, finished: done, updateCallbackDone: done, skipTransition() {} };
        };
      },
    },
    async (page) => {
      await toRoundTwo(page);
      // The bets were on the page, and the wait after a change of round began, at the press of
      // "Next round". A press after that wait counts, however late the texts changed.
      await act(page, "bet-true");
      await page.waitForSelector("#game-outcome", { timeout: 15000 });
      assert.equal(await outcome(page), "busted");
      // The title keeps the keyboard's focus through the late change of its words.
      await act(page, "next");
      await page.waitForFunction((title) => document.querySelector("#game-title")?.textContent === title, rounds[2].title);
      assert.equal(await focused(page), "game-title", "the new round's title has the focus");
      assert.deepEqual(page.errors, []);
    },
  ));

// --- The arcade stage ----------------------------------------------------------------------

const bars = (page) => page.$$eval("#game .track .bar", (all) => all.map((bar) => bar.dataset.state));

test("the focus moves with the screen, not some time after it", async () => {
  // A key pressed just after a screen changes must not lose the focus it moved: so the game
  // may not leave its own move of the focus to a timer. Here every timer is 300 ms late.
  const page = await browser.newPage();
  try {
    await page.addInitScript(() => {
      const real = window.setTimeout;
      window.setTimeout = (run, ms, ...rest) => real(run, (ms || 0) + 300, ...rest);
    });
    await page.goto(`${BASE}/game`);
    await started(page);
    await act(page, "start");
    assert.equal(await focused(page), "game-title", "on a round, at once");
    await act(page, "bet-true");
    await outcome(page);
    assert.equal(await focused(page), "game-outcome", "on a result, at once");
    await act(page, "next");
    await page.waitForFunction((title) => document.querySelector("#game-title")?.textContent === title, rounds[1].title);
    assert.equal(await focused(page), "game-title", "on the next round, as soon as it is drawn");
  } finally {
    await page.close();
  }
});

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
      // The main button's words against each end of its gradient: 4.5 to 1 at least.
      const contrast = await page.$eval('[data-action="start"]', (el) => {
        const rgb = (colour) => colour.match(/[\d.]+/g).slice(0, 3).map(Number);
        const light = (colour) => {
          const [r, g, b] = rgb(colour).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const style = getComputedStyle(el);
        const words = light(style.color);
        return style.backgroundImage.match(/rgba?\([^)]+\)/g).map((stop) => (Math.max(light(stop), words) + 0.05) / (Math.min(light(stop), words) + 0.05));
      });
      assert.equal(contrast.length, 2, "the main button has a gradient of two colours");
      for (const ratio of contrast) assert.ok(ratio >= 4.5, `the main button's words are ${ratio.toFixed(2)} to 1 against an end of its gradient`);
      assert.equal(await page.getAttribute("#game .hops", "aria-hidden"), "true");
      await page.keyboard.press("Tab");
      for (let i = 0; i < 40 && (await focused(page)) !== "start"; i++) await page.keyboard.press("Tab");
      const outline = await page.$eval('[data-action="start"]', (el) => getComputedStyle(el).outlineStyle);
      assert.notEqual(outline, "none", "keyboard focus shows on the stage");
    });
});

// --- The verdict, and what the referee did -------------------------------------------------

// What each outcome shows, as game/src/story.rs has it: the stamp, the mark on the claim's
// card, the number line, and the words of the strip's three steps.
const STORY = {
  proved: {
    title: "Proved!", points: "+100 points", stamp: "PROVED", mark: "shield", line: "all", bet: "Always true", shake: false,
    did: "AnTT checked every possible number at once. A test could only try some.", verdict: "The claim is always true.",
  },
  "not-broken": {
    title: "Not broken.", points: "No points", stamp: "NOT BROKEN", mark: "shield", line: "yours-safe-all", bet: "I can break it", shake: true,
    did: "Your numbers don't break it, and AnTT proved that no numbers do.", verdict: "The claim is always true.",
  },
  busted: {
    title: "Busted!", points: "No points", stamp: "BUSTED", mark: "crack", line: "stopped", bet: "Always true", shake: true,
    did: "The proof failed. AnTT found numbers that break the claim.", verdict: "The claim is not always true.",
  },
  "broke-it": {
    title: "You broke it!", points: "+200 points", stamp: "BROKEN", mark: "crack", line: "yours-breaks", bet: "I can break it", shake: false,
    did: "AnTT put your numbers into the rule. They break the claim.", verdict: "The claim is not always true.",
  },
  "out-of-tries": {
    title: "Out of tries.", points: "+100 points", stamp: "OUT OF TRIES", mark: "crack", line: "yours-safe-theirs", bet: "I can break it", shake: false,
    did: "Your numbers don't break it. AnTT found numbers that do.", verdict: "The claim is not always true.",
  },
};

/** How many lines of the claim's words the mark on its card (crack or shield) is drawn across. */
const wordsUnderTheMark = (page) =>
  page.evaluate(() => {
    const mark = document.querySelector("#game .claim .mark");
    if (!mark) return 0;
    const box = mark.getBoundingClientRect();
    const words = document.createTreeWalker(document.querySelector("#game .claim"), NodeFilter.SHOW_TEXT);
    let lines = 0;
    for (let node; (node = words.nextNode()); ) {
      if (mark.contains(node)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const line of range.getClientRects())
        if (line.right > box.left && line.left < box.right && line.bottom > box.top && line.top < box.bottom) lines += 1;
    }
    return lines;
  });

/** Checks a result's stamp, mark and strip against STORY. */
async function tellsItsStory(page, key) {
  const story = STORY[key];
  assert.equal(await outcome(page), key);
  assert.equal(await page.getAttribute("#game .stamp", "data-stamp"), story.stamp, `${key}: the stamp`);
  assert.equal(await page.getAttribute("#game .stamp", "aria-hidden"), "true");
  assert.equal(await page.getAttribute("#game .claim", "data-mark"), story.mark, `${key}: the mark on the claim's card`);
  assert.equal(await page.$eval("#game .claim", (el) => el.classList.contains("shake")), story.shake, `${key}: a wrong bet shakes the card`);
  assert.equal(await wordsUnderTheMark(page), 0, `${key}: the mark is beside the claim's words, not across them`);
  assert.equal(await page.getAttribute("#game .numberline", "data-line"), story.line, `${key}: the number line`);
  assert.equal(await page.getAttribute("#game .numberline", "aria-hidden"), "true");
  assert.ok((await text(page, "#strip-bet")).includes(story.bet), `${key}: step 1 names the bet`);
  assert.ok((await text(page, "#strip-did")).includes(story.did), `${key}: step 2 says what AnTT did`);
  assert.ok((await text(page, "#strip-verdict")).includes(story.verdict), `${key}: step 3 is the verdict`);
  const line = await text(page, "#game-outcome");
  assert.ok(line.includes(story.title) && line.includes(story.points), `${key}: the result line has its title and points`);
  assert.ok(!line.includes(story.did), `${key}: and does not say what the strip says`);
  assert.equal(await page.$$eval("#game ol.strip > li", (all) => all.length), 3, `${key}: three steps`);
  assert.equal(await page.getAttribute("#game ol.strip", "role"), "list", `${key}: a list, also where its numbers are drawn by the page`);
  assert.ok(await tidy(page));
}

/** Starts a game and goes to round 2, which breaks, with a right bet on round 1. */
async function toRoundTwo(page) {
  await act(page, "start");
  await act(page, "bet-true");
  await outcome(page);
  await act(page, "next");
}

test("each outcome has its stamp, its mark and its strip", async () => {
  const [r1, r2] = rounds;
  await withGame({}, async (page) => {
    await act(page, "start");
    assert.ok(!(await page.$("#game .stamp, #game ol.strip, #game .claim[data-mark]")), "nothing is said before the bet");
    // While the referee is asked, step 2 says so.
    let answer;
    await page.route("**/api/play", (route) => (answer = () => route.continue()));
    await act(page, "bet-true");
    await page.waitForSelector('#strip-did [role="status"]');
    assert.ok((await text(page, "#strip-did")).includes("Checking…"));
    assert.equal(await page.getAttribute("#game .numberline", "data-line"), "checking");
    assert.ok((await text(page, "#strip-bet")).includes("Always true"), "step 1 names the bet while waiting");
    assert.equal((await text(page, "#strip-verdict")).replace("The verdict", "").trim(), "", "no verdict yet");
    answer();
    await tellsItsStory(page, "proved");
    assert.deepEqual(page.errors, []);
  });
  await withGame({}, async (page) => {
    await act(page, "start");
    await act(page, "bet-break");
    await guess(page, r1, r1.safe[0]);
    await tellsItsStory(page, "not-broken");
  });
  await withGame({}, async (page) => {
    await toRoundTwo(page);
    await act(page, "bet-true");
    await tellsItsStory(page, "busted");
  });
  await withGame({}, async (page) => {
    await toRoundTwo(page);
    await act(page, "bet-break");
    await guess(page, r2, r2.breaks[0]);
    await tellsItsStory(page, "broke-it");
  });
  await withGame({}, async (page) => {
    await toRoundTwo(page);
    await act(page, "bet-break");
    // A miss: the round goes on, so there is no stamp and no mark, and the verdict waits.
    await page.evaluate(() => {
      window.shakes = 0; // how many times the fields have started to shake
      document.addEventListener("animationstart", (e) => e.target.matches?.("#game .fields") && (window.shakes += 1));
    });
    await guess(page, r2, r2.safe[0]);
    assert.equal(await outcome(page), "miss");
    assert.ok(!(await page.$("#game .stamp")) && !(await page.$("#game .claim[data-mark]")), "a miss has no stamp and no mark");
    assert.equal(await page.getAttribute("#game .numberline", "data-line"), "yours-safe");
    assert.ok((await text(page, "#strip-did")).includes("AnTT put your numbers into the rule. They don't break the claim."));
    assert.ok((await text(page, "#strip-verdict")).includes("Not yet."));
    assert.ok(await page.$eval("#strip-verdict", (el) => el.classList.contains("dim")), "the verdict is dimmed");
    assert.ok(await page.$eval("#game .fields", (el) => el.classList.contains("shake")), "a miss shakes the fields");
    assert.ok((await text(page, "#game-outcome")).includes("2 tries left"), "the miss line is as before");
    assert.ok(await tidy(page));
    assert.equal(await page.evaluate(() => window.shakes), 1, "the first miss shakes the fields once");
    await guess(page, r2, r2.safe[0]);
    await page.waitForFunction(() => document.querySelector("#game-outcome")?.dataset.tries === "2");
    await page.waitForFunction(() => window.shakes === 2, null, { timeout: 2000 }).catch(() => {});
    assert.equal(await page.evaluate(() => window.shakes), 2, "the second miss shakes them again");
    await guess(page, r2, r2.safe[0]);
    await page.waitForFunction(() => document.querySelector("#game-outcome")?.dataset.tries === "3");
    await tellsItsStory(page, "out-of-tries");
  });
});

/** What a screen reader is given for an element: the texts in the browser's accessibility tree. */
async function spoken(page, selector) {
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { node } = await cdp.send("DOM.describeNode", { nodeId });
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  await cdp.detach();
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const texts = [];
  const walk = (n) => {
    if (n.role?.value === "StaticText") return texts.push(n.name.value);
    for (const id of n.childIds ?? []) walk(byId.get(id));
  };
  walk(nodes.find((n) => n.backendDOMNodeId === node.backendNodeId));
  return texts.join("").replace(/\s+/g, " ").trim();
}

test("a screen reader is given the score once, while it counts up too", () =>
  withGame({}, async (page) => {
    await act(page, "start");
    await act(page, "bet-true");
    assert.equal(await outcome(page), "proved");
    // The counting number is drawn over the real one; only the real one is to be read out.
    assert.equal(await page.$eval("#game-score .n", (el) => getComputedStyle(el, "::after").content !== "none"), true, "the counter is drawn");
    assert.equal(await spoken(page, "#game-score"), "Score 100", "the points just won are decoration: the result line says them");
  }));

/** Doubles the stage's own text size, as the text size in an iPhone's Settings changes it
 *  (the page's size stays), and returns the texts on the stage that did not follow. */
const textThatStays = (page) =>
  page.evaluate(() => {
    const stage = document.querySelector("#game .stage");
    const texts = [...stage.querySelectorAll("*")].filter(
      (el) => !el.closest("svg, canvas") && el.getClientRects().length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()),
    );
    const size = (el) => parseFloat(getComputedStyle(el).fontSize);
    const before = texts.map(size);
    stage.style.fontSize = `${2 * size(stage)}px`;
    const stays = texts.filter((el, i) => size(el) < 1.9 * before[i]).map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim().slice(0, 30)}`);
    stage.style.fontSize = "";
    return stays;
  });

test("every text on the stage follows the stage's text size", () =>
  withGame({}, async (page) => {
    assert.deepEqual(await textThatStays(page), [], "on the rules card");
    await toRoundTwo(page);
    await act(page, "bet-break");
    assert.deepEqual(await textThatStays(page), [], "on a round with fields");
    await guess(page, rounds[1], rounds[1].breaks[0]);
    assert.equal(await outcome(page), "broke-it");
    await page.click("#game details summary");
    await page.waitForSelector("#game details[open] pre");
    assert.deepEqual(await textThatStays(page), [], "on a result with its AnTT file open");
  }));

test("without scripts the stage says what the game needs, and does not say it is loading", async () => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(`${BASE}/game`);
    assert.ok(await page.isVisible("#game .stage noscript p"), "the stage says what is missing");
    assert.ok((await text(page, "#game .stage noscript p")).includes("The game needs JavaScript"));
    assert.ok(!(await page.isVisible("#game .loading")), "and does not say that the game is loading");
    assert.ok(await page.isVisible("#game-built"), "the panel about how the game is built is still there");
  } finally {
    await page.close();
  }
});

test("with reduced motion the same words are there and nothing moves", () =>
  withGame({ reducedMotion: "reduce" }, async (page) => {
    const moving = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
    await page.waitForSelector('[data-action="start"]');
    assert.equal(await moving(), 0, "nothing moves on the rules card");
    await toRoundTwo(page);
    assert.equal(await moving(), 0, "nothing moves on a round");
    await act(page, "bet-break");
    await guess(page, rounds[1], rounds[1].breaks[0]);
    await tellsItsStory(page, "broke-it");
    assert.equal(await moving(), 0, "nothing moves on a result");
    assert.equal(await score(page), 300);
  }));

// --- The effects layer ---------------------------------------------------------------------

const stage = (page, name) => page.getAttribute("#game .stage", name);
const bursts = async (page) => Number(await stage(page, "data-bursts"));

test("effects run, and stop for reduced motion", async () => {
  const r2 = rounds[1];
  await withGame({}, async (page) => {
    assert.equal(await stage(page, "data-grid"), "shader", "the grid is drawn by a shader");
    assert.equal(await stage(page, "data-motion"), "full");
    assert.equal(await stage(page, "data-bursts"), "0", "no burst before a verdict");
    await toRoundTwo(page);
    const before = await bursts(page);
    assert.ok(before >= 1, "a verdict throws sparks");
    await act(page, "bet-break");
    await guess(page, r2, r2.breaks[0]);
    assert.equal(await outcome(page), "broke-it");
    await page.waitForFunction((n) => Number(document.querySelector("#game .stage").dataset.bursts) >= n, before + 2);
    await act(page, "next"); // 450 ms after the result, with the particles still in the air
    assert.ok(await roundShown(page, 3), "Next round works while the effects run");
    assert.deepEqual(page.errors, []);
  });
  await withGame({ reducedMotion: "reduce" }, async (page) => {
    assert.equal(await stage(page, "data-motion"), "reduced");
    await toRoundTwo(page);
    await act(page, "bet-break");
    await guess(page, r2, r2.breaks[0]);
    assert.equal(await outcome(page), "broke-it");
    await page.waitForTimeout(1000);
    assert.equal(await stage(page, "data-bursts"), "0", "no burst with reduced motion");
    assert.deepEqual(page.errors, []);
  });
});

test("nothing is drawn while the stage is out of view or the page is hidden", () =>
  withGame(
    {
      viewport: { width: 1100, height: 500 },
      init: () => {
        window.draws = 0; // how many times the shader has drawn the grid
        const draw = WebGL2RenderingContext.prototype.drawArrays;
        WebGL2RenderingContext.prototype.drawArrays = function (...args) {
          window.draws += 1;
          return draw.apply(this, args);
        };
      },
    },
    async (page) => {
      const drawn = async () => {
        const before = await page.evaluate(() => window.draws);
        await page.waitForTimeout(1000);
        return (await page.evaluate(() => window.draws)) - before;
      };
      const settle = () => page.waitForTimeout(400);
      assert.equal(await stage(page, "data-grid"), "shader");
      const idle = await drawn();
      assert.ok(idle >= 3 && idle <= 36, `between verdicts the grid is drawn about 30 times a second, not ${idle}`);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForFunction(() => document.querySelector("#game .stage").getBoundingClientRect().bottom < 0);
      await settle();
      assert.equal(await drawn(), 0, "nothing is drawn while the stage is scrolled out of view");
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle();
      assert.ok((await drawn()) >= 3, "and the grid drifts again when it is back");
      // A hidden tab, as the page is told of it.
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { get: () => true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await settle();
      assert.equal(await drawn(), 0, "nothing is drawn while the page is hidden");
      await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await settle();
      assert.ok((await drawn()) >= 3, "and the grid drifts again when the page is shown");
    },
  ));

test("a stage that changes size is not shown with an empty grid", () =>
  withGame(
    {
      init: () => {
        // The grid's canvas is emptied when its size is set, and filled when the shader draws.
        window.empty = false;
        window.shownEmpty = 0;
        const height = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "height");
        Object.defineProperty(HTMLCanvasElement.prototype, "height", {
          ...height,
          set(value) {
            if (this.classList.contains("fx-grid")) window.empty = true;
            height.set.call(this, value);
          },
        });
        const draw = WebGL2RenderingContext.prototype.drawArrays;
        WebGL2RenderingContext.prototype.drawArrays = function (...args) {
          window.empty = false;
          return draw.apply(this, args);
        };
      },
    },
    async (page) => {
      assert.equal(await stage(page, "data-grid"), "shader");
      // A watcher made after the game's own is told of a new size after it, in the same frame:
      // the last thing that happens before the browser paints that frame.
      await page.evaluate(() => new ResizeObserver(() => window.empty && (window.shownEmpty += 1)).observe(document.querySelector("#game .stage")));
      await act(page, "start"); // a round is a different height from the rules card
      await act(page, "bet-true"); // and a result is taller
      await outcome(page);
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.shownEmpty), 0, "no frame was painted with the grid's canvas empty");
    },
  ));

test("without WebGL the game plays", () =>
  withGame(
    {
      init: () => {
        const real = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
          return kind === "webgl2" ? null : real.call(this, kind, ...rest);
        };
      },
    },
    async (page) => {
      assert.equal(await stage(page, "data-grid"), "still", "a still background in place of the grid");
      await act(page, "start");
      await act(page, "bet-true");
      assert.equal(await outcome(page), "proved");
      assert.ok((await bursts(page)) >= 1, "the sparks need no WebGL");
      assert.deepEqual(page.errors, []);
    },
  ));

test("losing the graphics context mid-round leaves the round playable", () =>
  withGame({}, async (page) => {
    const r2 = rounds[1];
    await toRoundTwo(page);
    await act(page, "bet-break");
    assert.equal(await stage(page, "data-grid"), "shader");
    // What Safari does to a page in the background: it takes the graphics context away.
    await page.evaluate(() => document.querySelector("canvas.fx-grid").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
    await page.waitForSelector('#game .stage[data-grid="still"]');
    await guess(page, r2, r2.breaks[0]);
    assert.equal(await outcome(page), "broke-it");
    assert.equal(await score(page), 300);
    assert.deepEqual(page.errors, []);
  }));

test("canvases are hidden from screen readers and from the pointer", () =>
  withGame({ deviceScaleFactor: 3 }, async (page) => {
    for (const name of ["fx-grid", "fx-over"]) {
      const canvas = await page.$eval(`#game .stage > canvas.${name}`, (el) => ({
        hidden: el.getAttribute("aria-hidden"),
        pointer: getComputedStyle(el).pointerEvents,
        width: el.width,
        shown: el.clientWidth,
      }));
      assert.equal(canvas.hidden, "true", `${name} is hidden from screen readers`);
      assert.equal(canvas.pointer, "none", `${name} takes no clicks`);
      assert.ok(canvas.shown > 0 && canvas.width > canvas.shown, `${name} is drawn sharper than one dot per pixel`);
      assert.ok(canvas.width <= 2 * canvas.shown + 1, `${name} is at most twice as fine as the page (${canvas.width} for ${canvas.shown})`);
    }
    assert.equal(await page.$$eval("#game > *", (all) => all.length), 1, "the stage is still the game's only child");
    assert.ok(await tidy(page));
  }));

// --- On an iPhone --------------------------------------------------------------------------

// An iPhone's screen, touch and browser name. The engine here is still Chromium; the last
// scenario runs in WebKit, Safari's engine, where it is installed.
const iphone = devices["iPhone 14"];
const tap = async (page, action) => {
  await page.waitForTimeout(PAUSE);
  await page.tap(`[data-action="${action}"]`);
};
const fill = async (page, round, numbers) => {
  for (const [i, input] of round.inputs.entries()) await page.fill(`#guess-${input.name}`, String(numbers[i]));
};
/** Plays a round with the right bet, by taps. */
async function tapRight(page, round) {
  if (round.holds) await tap(page, "bet-true");
  else {
    await tap(page, "bet-break");
    await fill(page, round, round.breaks[0]);
    await tap(page, "check");
  }
  return outcome(page);
}
/** The game's visible controls that are smaller than a fingertip: 44 by 44 CSS px. */
const smallControls = (page) =>
  page.$$eval("#game button, #game input, #game summary", (all) =>
    all
      .filter((el) => el.getClientRects().length)
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.99 || box.height < 43.99)
      .map(({ el, box }) => `${el.dataset.action || el.id || el.tagName.toLowerCase()}: ${Math.round(box.width)} by ${Math.round(box.height)}`),
  );
/** Waits for what moves once to come to rest: a verdict's stamp lands 2.6 times its size. */
const stillness = (page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
const fits = async (page, where) => {
  await stillness(page);
  assert.deepEqual(await smallControls(page), [], `every control is at least 44 by 44 ${where}`);
  assert.ok(await noSidewaysScroll(page), `nothing scrolls sideways ${where}`);
  // The stage clips what sticks out of it, so content that is too wide does not scroll the
  // page: it is cut off. That shows as the screen's content being wider than the screen.
  const cutOff = await page.$eval("#game .screen", (el) => el.scrollWidth - el.clientWidth);
  assert.ok(cutOff <= 0, `nothing is cut off at the stage's edge ${where} (${cutOff} px too wide)`);
  assert.equal(await wordsUnderTheMark(page), 0, `the mark on the claim's card is beside its words ${where}`);
};
/** Checks that the guess fields bring up the number keys and do not make Safari zoom in. */
async function fieldsSuitAPhone(page, round) {
  for (const input of round.inputs) {
    const field = await page.$eval(`#guess-${input.name}`, (el) => ({
      inputmode: el.getAttribute("inputmode"),
      size: parseFloat(getComputedStyle(el).fontSize),
    }));
    assert.equal(field.inputmode, "numeric", `${input.name} asks for the number keys`);
    assert.ok(field.size >= 16, `${input.name}'s text is ${field.size} px: under 16, Safari zooms in on it`);
  }
}

test("on an iPhone, every control is big enough and a round can be tapped through", () =>
  withGame(iphone, async (page) => {
    const last = rounds[N - 1];
    assert.equal(last.inputs.length, 3, "the last round has three fields");
    // Safari on an iPhone shows a button as pressed only where the page listens for touches.
    const cdp = await page.context().newCDPSession(page);
    const { result } = await cdp.send("Runtime.evaluate", { expression: 'document.querySelector("#game")' });
    const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
    await cdp.detach();
    assert.ok(listeners.some((l) => l.type === "touchstart" && l.passive), "the game listens for touches, without holding up scrolling");
    await fits(page, "on the rules card");
    await tap(page, "start");
    const bets = await page.$$eval("#game .bets button", (all) => all.map((el) => el.getBoundingClientRect()).map((b) => ({ top: b.top, width: b.width })));
    assert.equal(bets[0].top, bets[1].top, "the two bets share a row");
    assert.ok(Math.abs(bets[0].width - bets[1].width) < 1, "and each has half of it");
    await fits(page, "on a round");
    assert.equal(await tapRight(page, rounds[0]), "proved");
    await fits(page, "on a result");
    await tap(page, "next");
    await tap(page, "bet-break");
    await fieldsSuitAPhone(page, rounds[1]);
    await fits(page, "on a round's field");
    await fill(page, rounds[1], rounds[1].breaks[0]);
    await tap(page, "check");
    assert.equal(await outcome(page), "broke-it");
    await fits(page, "on a result with numbers");
    await tap(page, "next");
    for (const round of rounds.slice(2, -1)) {
      await tapRight(page, round);
      await tap(page, "next");
    }
    await tap(page, "bet-break");
    await fieldsSuitAPhone(page, last);
    await fits(page, "on the last round's three fields");
    await tap(page, "start-over");
    await fits(page, "on the restart question");
    await tap(page, "restart-no");
    await fill(page, last, last.breaks[0]);
    await tap(page, "check");
    await outcome(page);
    await fits(page, "on the last result");
    await tap(page, "next");
    await page.waitForSelector("#game-total");
    await fits(page, "on the end screen");
    assert.deepEqual(page.errors, []);
  }));

test("the largest text on the narrowest iPhone still fits", () =>
  withGame({ ...iphone, viewport: { width: 320, height: 568 } }, async (page) => {
    // What the largest text size in Settings does to a page that follows it.
    await page.evaluate(() => (document.documentElement.style.fontSize = "135%"));
    const last = rounds[N - 1];
    await fits(page, "on the rules card");
    await tap(page, "start");
    for (const round of rounds.slice(0, -1)) {
      await tapRight(page, round);
      await tap(page, "next");
    }
    await fits(page, "on a round");
    await tap(page, "bet-break");
    await fits(page, "on the three fields");
    await fill(page, last, last.breaks[0]);
    await tap(page, "check");
    await outcome(page);
    await fits(page, "on the result");
  }));

test("turning the phone mid-round keeps the round", () =>
  withGame(iphone, async (page) => {
    const r2 = rounds[1];
    await toRoundTwo(page);
    await tap(page, "bet-break");
    await fill(page, r2, r2.breaks[0]);
    await page.setViewportSize({ width: 844, height: 390 });
    // The canvases follow the stage to its new size.
    await page.waitForFunction(() => {
      const [stage, canvas] = [document.querySelector("#game .stage"), document.querySelector("canvas.fx-over")];
      // As game/src/perf.rs has it: 2 dots to the pixel at most, fewer on a very tall stage.
      const dots = Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(2_000_000 / (stage.clientWidth * stage.clientHeight))));
      return canvas.clientWidth === stage.clientWidth && Math.abs(canvas.width - stage.clientWidth * dots) <= 1;
    });
    const typed = await page.inputValue(`#guess-${r2.inputs[0].name}`);
    assert.equal(typed, String(r2.breaks[0][0]), "the typed number is still there");
    await fits(page, "on its side");
    await tap(page, "check");
    assert.equal(await outcome(page), "broke-it");
    assert.deepEqual(page.errors, []);
  }));

test("the result can be shared", async () => {
  const loseAll = async (page) => {
    await act(page, "start");
    for (const round of rounds) {
      if (round.holds) {
        await act(page, "bet-break");
        await guess(page, round, round.safe[0]);
      } else await act(page, "bet-true");
      await outcome(page);
      await act(page, "next");
    }
    await page.waitForSelector("#game-total");
  };
  const label = async (page) => (await text(page, '[data-action="copy"]')).trim();
  // A phone's share sheet: closed by the player the first time, used the second, broken the third.
  const sheet = () => {
    navigator.share = (data) => {
      window.shares = (window.shares ?? 0) + 1;
      if (window.shares === 1) return Promise.reject(new DOMException("The player closed the sheet", "AbortError"));
      if (window.shares === 3) return Promise.reject(new DOMException("Not allowed", "NotAllowedError"));
      window.shared = data;
      return Promise.resolve();
    };
  };
  await withGame({ init: sheet }, async (page) => {
    await loseAll(page);
    assert.equal(await label(page), "Share result");
    await act(page, "copy");
    await page.waitForFunction(() => window.shares === 1);
    await page.waitForTimeout(200);
    assert.equal(await label(page), "Share result", "closing the sheet changes nothing");
    assert.ok(!(await page.$("#game textarea.share")), "and is not a failure");
    await act(page, "copy");
    await page.waitForFunction(() => window.shared);
    const shared = await page.evaluate(() => window.shared);
    assert.deepEqual(Object.keys(shared), ["text"]);
    assert.ok(shared.text.startsWith("Proof or Bust: 0 points"), shared.text);
    await act(page, "copy");
    // A share that fails falls back to copying: the button says so, or the text is shown to copy by hand.
    await page.waitForFunction(() => document.querySelector("#game textarea.share") || document.querySelector('[data-action="copy"]')?.textContent.includes("Copied"));
    assert.deepEqual(page.errors, []);
  });
  await withGame({ init: () => delete Navigator.prototype.share }, async (page) => {
    await loseAll(page);
    assert.equal(await label(page), "Copy result", "where there is no share sheet");
  });
  // A share sheet that fails only after the player has started a new game: the game goes on.
  const slow = () => {
    navigator.share = () => new Promise((_, reject) => (window.failShare = reject));
  };
  await withGame({ init: slow }, async (page) => {
    await loseAll(page);
    await act(page, "copy");
    await page.waitForFunction(() => window.failShare);
    await act(page, "again");
    await page.waitForSelector('[data-action="bet-true"]');
    await page.evaluate(() => window.failShare(new DOMException("Not allowed", "NotAllowedError")));
    await page.waitForTimeout(300);
    assert.deepEqual(page.errors, [], "nothing breaks");
    await act(page, "bet-true");
    assert.equal(await outcome(page), "proved", "and the new game can be played");
  });
});

test("the game can be added to the Home Screen", () =>
  withGame({}, async (page) => {
    const manifest = await page.request.get(`${BASE}/manifest.webmanifest`);
    assert.equal(manifest.status(), 200);
    const app = await manifest.json();
    assert.equal(app.name, "Proof or Bust");
    assert.equal(app.start_url, "/game");
    assert.equal(app.display, "standalone");
    for (const icon of app.icons) {
      const answer = await page.request.get(BASE + icon.src);
      assert.equal(answer.status(), 200, icon.src);
      assert.equal(answer.headers()["content-type"], "image/png", icon.src);
    }
    const icon = await page.request.get(`${BASE}/icons/proof-or-bust-180.png`);
    assert.equal(icon.status(), 200);
    assert.equal(icon.headers()["content-type"], "image/png");
    const head = (selector, name) => page.$eval(`head ${selector}`, (el, n) => el.getAttribute(n), name);
    assert.equal(await head('link[rel="manifest"]', "href"), "/manifest.webmanifest");
    assert.equal(await head('link[rel="apple-touch-icon"]', "href"), "/icons/proof-or-bust-180.png");
    assert.equal(await head('meta[name="apple-mobile-web-app-title"]', "content"), "Proof or Bust");
    assert.equal(await head('meta[name="theme-color"]', "content"), "#0a0c1c");
    const viewport = await head('meta[name="viewport"]', "content");
    assert.ok(!/viewport-fit|user-scalable/.test(viewport), "the page can still be zoomed, and stays inside the safe area");
  }));

test("a short game plays in WebKit, Safari's engine", { skip: process.env.WEBKIT ? false : "set WEBKIT=1 where Playwright's WebKit is installed" }, async () => {
  const safari = await webkit.launch();
  try {
    const page = await safari.newPage(iphone);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`${BASE}/game`);
    await started(page);
    await tap(page, "start");
    assert.equal(await tapRight(page, rounds[0]), "proved");
    await tap(page, "next");
    assert.equal(await tapRight(page, rounds[1]), "broke-it");
    assert.equal(await score(page), 300);
    assert.ok(["shader", "still"].includes(await stage(page, "data-grid")));
    assert.ok(await noSidewaysScroll(page));
    assert.deepEqual(errors, []);
  } finally {
    await safari.close();
  }
});

// --- Under the game ------------------------------------------------------------------------

test("the page explains itself under the game", () =>
  withGame({ viewport: { width: 390, height: 800 } }, async (page) => {
    assert.equal(await page.$eval("#game-built", (el) => el.open), false, "the panel is closed at first");
    assert.ok(!(await page.$("#game #game-built")), "and is the page's own, not the game's");
    await page.click("#game-built summary");
    const says = await text(page, "#game-built");
    assert.ok(says.includes("Leptos") && says.includes("WebAssembly"), "it names what the game is written in");
    assert.match(says, /about \d+ KB to download/, "and what it weighs");
    assert.ok(await page.$('#game-built a[href="https://github.com/and3rn3t/rattle/tree/main/demo/site/game"]'), "a link to the source");
    const small = await page.$$eval("#game-built summary, #game-built input", (all) =>
      all.map((el) => el.getBoundingClientRect()).filter((box) => box.width < 43.99 || box.height < 43.99).map((box) => `${Math.round(box.width)} by ${Math.round(box.height)}`),
    );
    assert.deepEqual(small, [], "its summary and its switch are at least 44 by 44");

    assert.ok(await page.$eval("#fx-readout", (el) => el.hidden), "the readout is hidden at first");
    await page.check("#fx-readout-switch");
    // Frames are counted only while the stage can be seen, and the switch is under the stage:
    // on a short screen the stage has scrolled away by now. A person looks back up at it.
    await page.locator("#fx-readout").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const readout = document.querySelector("#fx-readout");
      return !readout.hidden && /^\d+ fps · \d+ particles$/.test(readout.textContent) && !readout.textContent.startsWith("0 fps");
    });
    assert.ok(await page.isVisible("#fx-readout"), "the switch shows frames per second and live particles");
    assert.equal(await page.getAttribute("#fx-readout", "aria-hidden"), "true");
    await page.uncheck("#fx-readout-switch");
    await page.waitForFunction(() => document.querySelector("#fx-readout").hidden);

    const panels = await page.$$eval(".panels figure", (all) =>
      all.map((figure) => ({ drawing: figure.querySelector("svg")?.getAttribute("aria-hidden"), caption: figure.querySelector("figcaption")?.textContent ?? "" })),
    );
    assert.equal(panels.length, 3, "the referee is explained in three panels");
    for (const panel of panels) assert.ok(panel.drawing === "true" && panel.caption.length > 40, "each has a drawing and its sentence");
    assert.ok(panels[0].caption.includes("A test can only try some numbers"));
    assert.ok(await noSidewaysScroll(page), "nothing scrolls sideways at 390 px");
    assert.deepEqual(page.errors, []);
  }));
