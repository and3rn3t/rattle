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
