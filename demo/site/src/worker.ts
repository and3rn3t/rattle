// The website's Worker. Static pages are served as assets without running this; it handles
// only /api/*: the playground's checks and the game's rounds, which it passes to a small pool
// of containers that run AnTT (container/server.py).

import { DurableObject } from "cloudflare:workers";

interface Env {
  CHECKER: DurableObjectNamespace<Checker>;
  CHECKS: RateLimit;
  PLAYS: RateLimit;
}

// Containers in the pool. Each runs two checks at a time and queues the rest briefly.
const POOL_SIZE = 2;
// A container stops after this long without a request; the next check starts it again.
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;
// The checker accepts files of up to 20,000 bytes; JSON escaping can double that.
const MAX_BODY = 50_000;

/** One container running the checker, started on its first request. */
export class Checker extends DurableObject<Env> {
  private starting: Promise<void> | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const container = ctx.container!;
    if (container.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
    }
  }

  async fetch(request: Request): Promise<Response> {
    // Concurrent requests share one start.
    this.starting ??= this.start().finally(() => {
      this.starting = undefined;
    });
    await this.starting;
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");
    return this.ctx.container!.getTcpPort(8080).fetch(forwarded);
  }

  private async start(): Promise<void> {
    const container = this.ctx.container!;
    if (!container.running) {
      container.start({ image: container.images.base, instance: "basic", enableInternet: false });
    }
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    const port = container.getTcpPort(8080);
    let lastError: unknown;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const response = await port.fetch("http://container/health", { signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        if (response.ok) return;
        lastError = new Error(`health check returned ${response.status}`);
      } catch (error) {
        lastError = error;
      }
      await scheduler.wait(200);
    }
    throw new Error("the checker did not start", { cause: lastError });
  }
}

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const route = { "/api/check": "/check", "/api/play": "/play", "/api/warm": "/health" }[pathname];
    if (!route) return json(404, { error: "No such API." });
    if (request.method !== "POST") return json(405, { error: "Use POST." });

    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const limiter = route === "/play" ? env.PLAYS : env.CHECKS;
    const { success } = await limiter.limit({ key: `${route}:${ip}` });
    if (!success) return json(429, { error: "That is a lot of checks in a minute. Wait a moment and try again." });

    let body: string | undefined;
    if (route !== "/health") {
      if (!request.headers.get("content-type")?.startsWith("application/json"))
        return json(415, { error: "Send JSON." });
      body = await request.text();
      if (body.length > MAX_BODY)
        return json(413, { error: route === "/check" ? "The file is too long." : "The request is too long." });
    }

    // Any container can check any file, so pick one at random.
    const name = `checker-${Math.floor(Math.random() * POOL_SIZE)}`;
    try {
      return await env.CHECKER.getByName(name).fetch(`http://checker${route}`, {
        method: body === undefined ? "GET" : "POST",
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body,
      });
    } catch (error) {
      console.error("checker failed", name, error);
      return json(503, { error: "The checker is not available just now. Try again in a minute." });
    }
  },
} satisfies ExportedHandler<Env>;
