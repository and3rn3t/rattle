// Builds the demo website's pages into demo/site/public/ from the demo kit's own pages.
//
//   TOUR_OUTPUT=FILE node demo/site/build.mjs
//
// build.sh runs the tour to make TOUR_OUTPUT, then this. The pages are the Markdown files under
// demo/, so the site says what the repository says. Links to other files in the repository go
// to GitHub (RATTLE_REPO, owner/name, else the one `origin` names; RATTLE_REF, default main).
// A link to a file that does not exist stops the build. Vite then bundles them with the Worker
// (src/worker.ts), which runs the playground's checks: see README.md.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";
import { gfmHeadingId } from "marked-gfm-heading-id";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const out = path.join(here, "public");

function die(msg) {
  console.error(`build.mjs: ${msg}`);
  process.exit(1);
}

// A check that stops the build. The checks throw this, so that they can be tested, and the
// build turns it into `die`.
class Stop extends Error {}

function git(...args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
}

function repoSlug() {
  if (process.env.RATTLE_REPO) return process.env.RATTLE_REPO;
  const url = git("remote", "get-url", "origin");
  const m = url.match(/^(?:https:\/\/github\.com\/|git@github\.com:)([^/]+\/[^/]+?)(?:\.git)?$/);
  if (!m) die(`origin (${url}) is not on GitHub: set RATTLE_REPO=owner/name`);
  return m[1];
}

const repo = repoSlug();
const ref = process.env.RATTLE_REF || "main";
const commit = git("rev-parse", "HEAD");
const github = `https://github.com/${repo}`;

// Each page: its Markdown source, the path it is served at, and its name in the navigation.
const pages = [
  // The site's own pages link as if they were in demo/, like the others.
  { src: "demo/site/pages/index.md", links: "demo/index.md", out: "index", nav: "Home" },
  { src: "demo/site/pages/game.md", links: "demo/game.md", out: "game", nav: "Play" },
  { src: "demo/site/pages/tour.md", links: "demo/tour.md", out: "tour", nav: "Watch it run" },
  { src: "demo/HOW_IT_WORKS.md", out: "how-it-works", nav: "How it works" },
  {
    src: "demo/exercises/README.md",
    out: "exercises",
    nav: "Exercises",
    // The exercise files are shown further down the page, so its links to them go there.
    append: "demo/site/pages/exercise-files.md",
    localFiles: Object.fromEntries(
      ["1-compute", "2-arithmetic", "3-branches", "4-induction", "5-find-the-bug"].map((id, i) => [
        `demo/exercises/src/${["E1_Compute", "E2_Arithmetic", "E3_Branches", "E4_Induction", "E5_FindTheBug"][i]}.antt`,
        `#${id}`,
      ]),
    ),
  },
  { src: "demo/READING_OUTPUT.md", out: "reading-output", nav: "Reading the output" },
  { src: "demo/site/pages/playground.md", links: "demo/playground.md", out: "playground", nav: "Playground" },
  { src: "demo/GLOSSARY.md", out: "glossary", nav: "Glossary" },
  { src: "demo/README.md", out: "try-it", nav: "Run it yourself" },
];
const pageBySrc = new Map(pages.map((p) => [p.src, p]));
const urlOf = (p) => (p.out === "index" ? "/" : `/${p.out}`);

const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// --- Links ---------------------------------------------------------------------------------

function resolveLink(href, fromSrc) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#") || href.startsWith("/")) return href;
  const [file, hash] = href.split("#");
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(fromSrc), file));
  const page = pageBySrc.get(target);
  const anchor = hash ? `#${hash}` : "";
  const local = pageBySrc.get(fromSrc)?.localFiles?.[target];
  if (local) return local;
  if (page) return urlOf(page) + anchor;
  const abs = path.join(root, target);
  if (!fs.existsSync(abs)) die(`${fromSrc} links to ${href}, which does not exist`);
  const kind = fs.statSync(abs).isDirectory() ? "tree" : "blob";
  return `${github}/${kind}/${ref}/${target}${anchor}`;
}

// --- Terminal output -----------------------------------------------------------------------

// Turns the tour's ANSI colours into spans. It uses bold (1), dim (2), cyan (36) and reset (0).
function ansiToHtml(text) {
  let out = "";
  let open = false;
  const parts = text.split(/\x1b\[([0-9;]*)m/);
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) {
      out += escapeHtml(parts[i]);
      continue;
    }
    if (open) out += "</span>";
    open = false;
    const codes = parts[i].split(";").filter((c) => c && c !== "0");
    const cls = codes.map((c) => ({ 1: "b", 2: "dim", 36: "cyan" })[c]).filter(Boolean);
    if (cls.length) {
      out += `<span class="${cls.join(" ")}">`;
      open = true;
    }
  }
  return out + (open ? "</span>" : "");
}

function tourParts() {
  const file = process.env.TOUR_OUTPUT;
  if (!file) die("set TOUR_OUTPUT to the output of `NO_PAUSE=1 demo/tour.sh` (build.sh does this)");
  let text = fs.readFileSync(file, "utf8");
  text = text.split(root + "/").join(""); // the tour prints absolute paths
  const parts = text.split(/\n(?=\S*━━)/).map((p) => p.replace(/^\n+|\n+$/g, "")).filter(Boolean);
  if (parts.length !== 2) die(`expected the tour to have 2 parts, found ${parts.length}`);
  return parts;
}

// --- Code ----------------------------------------------------------------------------------

function highlightAntt(code) {
  return code
    .split("\n")
    .map((line) => {
      const i = line.indexOf("--");
      return i < 0 ? escapeHtml(line) : escapeHtml(line.slice(0, i)) + `<span class="comment">${escapeHtml(line.slice(i))}</span>`;
    })
    .join("\n");
}

// A blank line ends a raw HTML block in Markdown, so blocks that go into the Markdown keep
// their newlines as &#10;, on one line.
const oneLine = (html) => html.replace(/\n/g, "&#10;");

function codeBlock(code, lang) {
  const body = lang === "antt" ? highlightAntt(code) : escapeHtml(code);
  return `<pre class="code"><code>${oneLine(body)}</code></pre>`;
}

function fileBlock(file) {
  const abs = path.join(root, file);
  if (!fs.existsSync(abs)) die(`no such file: ${file}`);
  const code = fs.readFileSync(abs, "utf8").replace(/\n$/, "");
  const lang = file.endsWith(".antt") ? "antt" : "";
  return `<figure class="file"><figcaption><a href="${github}/blob/${ref}/${file}">${escapeHtml(file)}</a></figcaption>${codeBlock(code, lang)}</figure>`;
}

// --- The diagram ---------------------------------------------------------------------------

// Boxes in the diagram that have a glossary entry, by their Mermaid node name.
const diagramLinks = {
  contracts: "contract",
  frontend: "front-end",
  mir: "mir",
  tactic: "default-tactic",
  antt: "antt",
  backend: "backend",
  model: "machine-model",
};

export function diagramSource() {
  const md = fs.readFileSync(path.join(root, "demo/HOW_IT_WORKS.md"), "utf8");
  const m = md.match(/```mermaid\n([\s\S]*?)```/);
  if (!m) die("demo/HOW_IT_WORKS.md has no mermaid block");
  return m[1];
}

export const sha256 = (s) => createHash("sha256").update(s).digest("hex");

function diagramSvg(source) {
  const file = path.join(here, "pipeline.svg");
  if (!fs.existsSync(file)) die("demo/site/pipeline.svg is missing: run demo/site/render-diagram.sh");
  let svg = fs.readFileSync(file, "utf8");
  const m = svg.match(/^<!-- source sha256: ([0-9a-f]+) -->\n/);
  if (!m || m[1] !== sha256(source))
    die("demo/site/pipeline.svg is older than the diagram in demo/HOW_IT_WORKS.md: run demo/site/render-diagram.sh");
  svg = svg.slice(m[0].length);
  // Make the boxes that have a glossary entry into links.
  for (const [node, term] of Object.entries(diagramLinks)) {
    const re = new RegExp(`(<g[^>]*\\bid="[^"]*flowchart-${node}-\\d+"[^>]*>)([\\s\\S]*?</g>\\s*</g>)`);
    if (!re.test(svg)) die(`the diagram has no box called ${node}`);
    svg = svg.replace(re, `<a href="/glossary#term-${term}" aria-label="${term} in the glossary">$1$2</a>`);
  }
  return `<figure class="diagram">${svg}<figcaption>Boxes with a glossary entry are links.</figcaption></figure>`;
}

// --- The playground ------------------------------------------------------------------------

// The exercises that the playground offers, as the checker knows them (container/server.py).
const exercises = [
  ["E1_Compute", "1. Compute"],
  ["E2_Arithmetic", "2. Arithmetic"],
  ["E3_Branches", "3. Branches"],
  ["E4_Induction", "4. Induction"],
  ["E5_FindTheBug", "5. Find the bug"],
];

const scratch = `-- A file of your own. It is checked as the module Scratch, with the same library as the
-- exercises. Holes (?name) are allowed: AnTT shows what each one has to prove.

from Prim.Native.Nat use ℕ, ◌+◌, ◌*◌
from std.Path use refl, ◌≡◌

pub two : 1 + 1 ≡ 2
two = refl
`;

// The editor, and the exercises as data for playground.js.
function playground() {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const data = exercises.map(([id, name]) => ({
    id,
    name,
    start: read(`demo/exercises/src/${id}.antt`),
    solution: read(`demo/exercises/solutions/src/${id}.antt`),
  }));
  data.push({ id: "Scratch", name: "Your own file", start: scratch, solution: null });
  // A JSON script ends at the first "</", so that is escaped.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const options = data.map((e) => `<option value="${e.id}">${escapeHtml(e.name)}</option>`).join("");
  return oneLine(`<div class="playground" id="playground">
<div class="toolbar">
<label>Exercise <select id="pg-exercise">${options}</select></label>
<button type="button" id="pg-check" class="primary">Check</button>
<button type="button" id="pg-reset">Start again</button>
<button type="button" id="pg-solution">Show a solution</button>
<span class="hint">Ctrl+Enter checks</span>
</div>
<textarea id="pg-editor" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="The AnTT file"></textarea>
<div class="result" aria-live="polite">
<p id="pg-verdict" class="verdict">Press <b>Check</b> to send the file to AnTT.</p>
<pre id="pg-output" class="terminal" hidden></pre>
</div>
</div>
<noscript><p>The playground needs JavaScript.</p></noscript>
<script type="application/json" id="pg-data">${json}</script>
<script src="/playground.js" defer></script>`);
}

// --- The game ------------------------------------------------------------------------------

const gameRounds = () => JSON.parse(fs.readFileSync(path.join(root, "demo/game/rounds.json"), "utf8"));

// Where game/build.sh leaves the compiled game, and the files of it that the page loads.
const gamePkg = path.join(here, "game/pkg");
const gameFiles = ["arcade_bg.wasm", "arcade.js"];

// The game's container, and what the game (game/, loaded by game-boot.js) shows of each round
// before the referee answers. The answers, the explanations and the AnTT files stay on the
// server (/api/play sends them).
function game() {
  const shown = gameRounds().map(({ id, picture, title, story, code, claim, inputs }) => ({ id, picture, title, story, code, claim, inputs }));
  const json = JSON.stringify(shown).replace(/</g, "\\u003c");
  return oneLine(`<div class="game" id="game"><div class="stage"><p class="loading">Loading the game…</p><noscript><p>The game needs JavaScript.</p></noscript></div></div>
<script type="application/json" id="game-data">${json}</script>
<script type="module" src="/game-boot.js"></script>
${builtPanel(gameSize(gamePkg))}`);
}

// A panel under the game that says how it is built, for a reader who wants to know. It is the
// page's own markup, so it is there even where the game could not start. `bytes` is what the
// compiled game weighs, compressed. The game listens to the switch (game/src/lib.rs).
export function builtPanel(bytes) {
  const repo = "https://github.com/and3rn3t/rattle/tree/main/demo";
  return oneLine(`<details class="built" id="game-built"><summary>How this game is built</summary>
<p>This game is written in Rust with Leptos and compiled to WebAssembly: about ${Math.round(bytes / 1024)} KB to download. The grid behind it is a shader running on your graphics card. The sparks are a small physics simulation, also in Rust. The referee is AnTT, a real proof checker, running on the server; nothing about a round's answer is in this page.</p>
<p>You can read <a href="${repo}/site/game">the game's source</a> and <a href="${repo}/game">the ten rounds</a> the referee checks.</p>
<p><label class="switch"><input type="checkbox" role="switch" id="fx-readout-switch"> Show frames per second and live particles</label></p>
</details>`);
}

// Stops the build if `text`, the game's page or a file of the compiled game, gives an answer
// away. `where` names it in the message. A compiled file is given as its bytes (a Buffer),
// which hold their texts as UTF-8, and a Buffer looks for a string as UTF-8.
export function checkNoSpoilers(text, where, rounds = gameRounds()) {
  for (const r of rounds) {
    if (text.includes(r.why) || text.includes(escapeHtml(r.why))) throw new Stop(`${where} contains the explanation of ${r.id}`);
  }
  if (text.includes("claim :") || text.includes('"holds"') || text.includes('"breaks"')) throw new Stop(`${where} contains a round's answers`);
}

// Stops the build if a round names no picture, or one that is not a drawing in `artDir`.
export function checkPictures(rounds, artDir) {
  for (const r of rounds) {
    if (!/^[a-z-]+$/.test(r.picture ?? "") || !fs.existsSync(path.join(artDir, `${r.picture}.svg`)))
      throw new Stop(`${r.id} names a picture that is not in ${path.relative(root, artDir)}: ${r.picture}`);
  }
}

// What a visitor downloads to play: the compiled game's files in `pkgDir`, compressed, in bytes.
export function gameSize(pkgDir) {
  return gameFiles.reduce((sum, f) => sum + gzipSync(fs.readFileSync(path.join(pkgDir, f))).length, 0);
}

// What only the game's page has in its head: the stage's styles, and what a phone needs to
// put the game on its Home Screen (the name under the icon, the icon, and the colour of the
// bars around the page).
const GAME_HEAD = `
  <link rel="stylesheet" href="/arcade.css">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="apple-touch-icon" href="/icons/proof-or-bust-180.png">
  <meta name="apple-mobile-web-app-title" content="Proof or Bust">
  <meta name="theme-color" content="#0a0c1c">`;

// The most the compiled game may be, compressed: 250 KB.
export const GAME_BUDGET = 256_000;

export function checkBudget(bytes) {
  if (bytes > GAME_BUDGET) throw new Stop(`the game is ${bytes} bytes compressed, over its budget of ${GAME_BUDGET}`);
}

// --- Pages ---------------------------------------------------------------------------------

function slug(s) {
  return s
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[`*]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function render(page, tour) {
  let md = fs.readFileSync(path.join(root, page.src), "utf8");
  if (page.append) md += "\n" + fs.readFileSync(path.join(root, page.append), "utf8");

  // Directives, each alone on a line: {{file PATH}}, {{terminal N}}.
  md = md.replace(/^\{\{file (\S+)\}\}$/gm, (_, f) => "\n" + fileBlock(f) + "\n");
  md = md.replace(/^\{\{terminal (\d)\}\}$/gm, (_, n) => `\n<pre class="terminal">${oneLine(ansiToHtml(tour[n - 1]))}</pre>\n`);
  md = md.replace(/^\{\{exercise (\S+)\}\}$/gm, (_, e) =>
    [
      "",
      `<div class="exercise">` +
        fileBlock(`demo/exercises/src/${e}.antt`) +
        `<p class="try"><a href="/playground#${e}">Try it in the playground</a></p>` +
        `<details><summary>Show a solution</summary>` +
        fileBlock(`demo/exercises/solutions/src/${e}.antt`) +
        `</details></div>`,
      "",
    ].join("\n"),
  );

  md = md.replace(/^\{\{playground\}\}$/gm, () => "\n" + playground() + "\n");
  md = md.replace(/^\{\{game\}\}$/gm, () => "\n" + game() + "\n");

  const source = page.links || page.src;
  const marked = new Marked(gfmHeadingId());
  let title = null;
  marked.use({
    walkTokens(token) {
      if (token.type === "link" || token.type === "image") token.href = resolveLink(token.href, source);
      if (token.type === "heading" && token.depth === 1 && !title) title = token.text.replace(/[`*]/g, "");
    },
    renderer: {
      code({ text, lang }) {
        if (lang === "mermaid") return diagramSvg(text + "\n");
        return codeBlock(text, lang);
      },
      tablerow({ text }) {
        // Glossary rows: give each term an anchor, so other pages can link to it.
        const m = text.match(/^<td><strong>(.*?)<\/strong><\/td>/);
        if (!m) return `<tr>\n${text}</tr>\n`;
        return `<tr id="term-${slug(m[1])}">\n${text}</tr>\n`;
      },
    },
  });
  const body = marked.parse(md);
  if (!title) die(`${page.src} has no title`);
  return { title, body };
}

function layout(page, title, body) {
  const nav = pages
    .map((p) => `<a href="${urlOf(p)}"${p === page ? ' aria-current="page"' : ""}>${p.nav}</a>`)
    .join("\n      ");
  const editLink = page.src.startsWith("demo/site/")
    ? ""
    : ` This page is <a href="${github}/blob/${ref}/${page.src}">${page.src}</a>.`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · Rattle demo</title>
  <meta name="description" content="A guided demo of Rattle, a Rust-like language whose programs are proved correct, and AnTT, the proof checker behind it.">
  <link rel="stylesheet" href="/style.css">${page.out === "game" ? GAME_HEAD : ""}
</head>
<body>
  <header>
    <a class="site" href="/">Rattle demo</a>
    <nav>
      ${nav}
    </nav>
  </header>
  <main>
${body}
  </main>
  <footer>
    <p>An unofficial demo of Rattle and AnTT, built from <a href="${github}/tree/${commit}">${repo}</a> at ${commit.slice(0, 10)}.${editLink}
    Rattle and AnTT are open source: see their <a href="${github}/blob/${ref}/rattle/LICENSE">licenses</a>.</p>
  </footer>
</body>
</html>
`;
}

function main() {
  checkPictures(gameRounds(), path.join(here, "game/art"));
  for (const f of gameFiles) if (!fs.existsSync(path.join(gamePkg, f))) die("the game is not compiled: run demo/site/game/build.sh");
  const tour = tourParts();
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out);
  for (const page of pages) {
    const { title, body } = render(page, tour);
    const html = layout(page, title, body);
    if (page.out === "game") checkNoSpoilers(html, "game.html");
    fs.writeFileSync(path.join(out, `${page.out}.html`), html);
  }
  const notFound = { src: "demo/site/404", out: "404", nav: "" };
  fs.writeFileSync(
    path.join(out, "404.html"),
    layout(notFound, "Not found", `<h1>Not found</h1>\n<p>There is no page here. Try <a href="/">the start</a>.</p>`),
  );
  for (const f of ["style.css", "arcade.css", "playground.js", "game-boot.js", "manifest.webmanifest"]) fs.copyFileSync(path.join(here, f), path.join(out, f));
  // The game's icons, for a phone's Home Screen. The SVG beside them is their source.
  fs.mkdirSync(path.join(out, "icons"));
  for (const f of fs.readdirSync(path.join(here, "icons")).filter((f) => f.endsWith(".png"))) {
    fs.copyFileSync(path.join(here, "icons", f), path.join(out, "icons", f));
  }
  // The compiled game, beside the pages. It must hold no answer either, and stay small.
  fs.mkdirSync(path.join(out, "arcade"));
  for (const f of gameFiles) {
    checkNoSpoilers(fs.readFileSync(path.join(gamePkg, f)), f);
    fs.copyFileSync(path.join(gamePkg, f), path.join(out, "arcade", f));
  }
  const size = gameSize(gamePkg);
  checkBudget(size);
  console.log(`build.mjs: the game is ${Math.round(size / 1024)} KB compressed (budget ${GAME_BUDGET / 1024} KB)`);
  console.log(`build.mjs: wrote ${pages.length + 1} pages to ${path.relative(process.cwd(), out) || "."}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    die(e.message);
  }
}
