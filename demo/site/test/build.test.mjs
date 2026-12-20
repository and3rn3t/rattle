// Tests for the checks that stop the site's build: npm run test:unit
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { GAME_BUDGET, builtPanel, checkBudget, checkNoSpoilers, checkPictures, gameSize } from "../build.mjs";

const site = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const rounds = JSON.parse(fs.readFileSync(path.join(site, "../game/rounds.json"), "utf8"));
const art = path.join(site, "game/art");
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "build-test-"));

test("a page or a compiled file with an answer stops the build", () => {
  assert.throws(() => checkNoSpoilers(`<p>${rounds[0].why}</p>`, "game.html"), /game\.html.*r01_xp/);
  assert.throws(() => checkNoSpoilers("claim : x", "arcade_bg.wasm"), /arcade_bg\.wasm/);
  assert.throws(() => checkNoSpoilers('{"holds":true}', "game.html"), /answers/);
  assert.throws(() => checkNoSpoilers('{"breaks":[[1]]}', "game.html"), /answers/);
  checkNoSpoilers('{"picture":"star"}', "game.html");
});

test("a round must name a picture that exists", () => {
  const dragon = rounds.map((r, i) => (i === 0 ? { ...r, picture: "dragon" } : r));
  assert.throws(() => checkPictures(dragon, art), /r01_xp.*dragon/);
  const none = rounds.map(({ picture, ...r }, i) => (i === 0 ? r : { ...r, picture }));
  assert.throws(() => checkPictures(none, art), /r01_xp/);
  const outside = rounds.map((r, i) => (i === 0 ? { ...r, picture: "../Cargo" } : r));
  assert.throws(() => checkPictures(outside, art), /r01_xp/);
  checkPictures(rounds, art);
});

test("the game's size is measured compressed, and has a budget", () => {
  const dir = scratch();
  fs.writeFileSync(path.join(dir, "arcade_bg.wasm"), Buffer.alloc(1_000_000));
  fs.writeFileSync(path.join(dir, "arcade.js"), "export default function init() {}\n");
  const size = gameSize(dir);
  assert.ok(size > 0 && size < 5000, `${size} bytes`);
  assert.equal(GAME_BUDGET, 256_000);
  checkBudget(256_000);
  assert.throws(() => checkBudget(256_001), /256001.*256000/);
});

test("the built panel states the measured size", () => {
  const panel = builtPanel(87_400);
  assert.match(panel, /^<details class="built" id="game-built"><summary>How this game is built<\/summary>/);
  assert.ok(panel.includes("about 85 KB to download"), "the size, in KB");
  assert.ok(panel.includes('href="https://github.com/and3rn3t/rattle/tree/main/demo/site/game"'), "a link to the game's source");
  assert.ok(panel.includes('href="https://github.com/and3rn3t/rattle/tree/main/demo/game"'), "a link to the rounds");
  assert.ok(panel.includes('<input type="checkbox" role="switch" id="fx-readout-switch">'), "the readout's switch");
  checkNoSpoilers(panel, "the built panel");
});

// Chromium, which the browser test runs in, takes none of these paths, so they are pinned here.
test("rules that only some versions of Safari understand are guarded", () => {
  const css = fs.readFileSync(path.join(site, "arcade.css"), "utf8");
  // On a Mac, Safari knows -apple-system-body too, and there it is 13 px: the stage's text
  // would shrink. Only a touch device (-webkit-touch-callout) takes the system's text size.
  const body = css.match(/@supports[^{]*-apple-system-body[^{]*\{/g) ?? [];
  assert.ok(body.length > 0, "the stage follows Dynamic Type somewhere");
  for (const rule of body) assert.match(rule, /and \(-webkit-touch-callout: none\)/, rule);
  // Safari 15.0 to 15.3 does not know "exclude" in a mask. Without the mask, the border's
  // gradient would cover the whole stage, so the border is drawn only where the mask works.
  const border = css.match(/@supports \(mask-composite: exclude\) \{\s*\.game \.stage::before \{[^}]*\}/);
  assert.ok(border, "the border is inside @supports (mask-composite: exclude)");
  assert.match(border[0], /mask:/);
  assert.equal(css.match(/mask:/g).length, 2, "and no mask is declared outside it (the prefixed one and the plain one)");
});

test("the boot script parses in a browser without top-level await", () => {
  const boot = fs.readFileSync(path.join(site, "game-boot.js"), "utf8");
  // Such a browser reads "await" outside a function as a mistake and runs none of the file,
  // so its message for a game that cannot start would never show. A function's body is read
  // by the same rule.
  assert.doesNotThrow(() => new Function(boot));
  assert.match(boot, /game-failed/);
});

test("an answer with letters outside ASCII is found in a compiled file", () => {
  // A compiled file is bytes, and holds its texts as UTF-8.
  const round = [{ id: "r99_cafe", why: "A café’s bill can’t go below zero — AnTT proved it." }];
  const compiled = Buffer.concat([Buffer.from([0, 97, 115, 109, 1, 0, 0, 0, 255, 254]), Buffer.from(round[0].why, "utf8"), Buffer.from([0, 200])]);
  assert.throws(() => checkNoSpoilers(compiled, "arcade_bg.wasm", round), /arcade_bg\.wasm.*r99_cafe/);
  checkNoSpoilers(Buffer.from([0, 97, 115, 109, 200, 201]), "arcade_bg.wasm", round);
  assert.throws(() => checkNoSpoilers(Buffer.from("…claim : x"), "arcade_bg.wasm", round), /answers/);
});
