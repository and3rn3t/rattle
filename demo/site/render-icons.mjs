// Draws the game's icons, icons/proof-or-bust-<size>.png, from icons/proof-or-bust.svg.
// iOS wants PNGs for the Home Screen (apple-touch-icon), and the manifest names the same two.
// The PNGs are checked in; run this (npm run icons) after changing the SVG.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const icons = path.join(path.dirname(fileURLToPath(import.meta.url)), "icons");
const svg = fs.readFileSync(path.join(icons, "proof-or-bust.svg"), "utf8");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
try {
  for (const size of [180, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<style>html, body { margin: 0 } svg { display: block; width: ${size}px; height: ${size}px }</style>${svg}`);
    const file = path.join(icons, `proof-or-bust-${size}.png`);
    await page.screenshot({ path: file });
    await page.close();
    console.log(`render-icons.mjs: wrote ${path.relative(process.cwd(), file)}`);
  }
} finally {
  await browser.close();
}
