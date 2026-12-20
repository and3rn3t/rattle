// A stand-in for the site's Worker, for the browser test: it serves the built pages from
// public/ and passes /api/play, /api/check and /api/warm to a running checker container, as
// src/worker.ts does. It has none of the Worker's own rules (the rate limits, the checks on
// the request), so those are not tested through it.
//
//   PORT=18082 CHECKER=http://127.0.0.1:18081 node test/e2e/serve.mjs
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const pages = fileURLToPath(new URL("../../public", import.meta.url));
const checker = process.env.CHECKER ?? "http://127.0.0.1:18081";
const port = Number(process.env.PORT ?? 18082);
const routes = { "/api/check": "/check", "/api/play": "/play", "/api/warm": "/health" };
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
};

async function api(request, response, route) {
  let body;
  if (route !== "/health") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    body = Buffer.concat(chunks);
  }
  const answer = await fetch(checker + route, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : {},
    body,
  });
  response.writeHead(answer.status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(await answer.text());
}

// /game is game.html, as the Worker's assets are set up; an unknown path gets 404.html.
async function page(response, pathname) {
  let file = pathname === "/" ? "/index.html" : pathname;
  if (!extname(file)) file += ".html";
  file = normalize(join(pages, file));
  let status = 200;
  let data;
  try {
    if (!file.startsWith(pages + sep)) throw new Error("outside public/");
    data = await readFile(file);
  } catch {
    status = 404;
    file = join(pages, "404.html");
    data = await readFile(file);
  }
  response.writeHead(status, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  response.end(data);
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://site");
  try {
    if (!pathname.startsWith("/api/")) return await page(response, pathname);
    const route = routes[pathname];
    if (!route) return response.writeHead(404, { "content-type": "application/json" }).end('{"error":"No such API."}');
    if (request.method !== "POST") return response.writeHead(405, { "content-type": "application/json" }).end('{"error":"Use POST."}');
    await api(request, response, route);
  } catch (error) {
    response.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ error: String(error) }));
  }
}).listen(port, "127.0.0.1", () => console.log(`serve.mjs: http://127.0.0.1:${port}, checker at ${checker}`));
