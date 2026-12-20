// The demo website: static pages built by build.mjs, and a Worker (src/worker.ts) that runs the
// playground's checks in containers. Build with build.sh, then deploy with `npx cf deploy`
// (see README.md).
import { bindings, defineConfig, defineContainer, exports } from "cf/config";
import * as entrypoint from "./src/worker.ts" with { type: "cf-worker" };

// The checker: AnTT and the exercises' library. container/prepare.sh makes its build context.
const checker = defineContainer({
  name: "rattle-demo-checker",
  schedulingPolicy: "durable-object",
  images: { base: { dockerfile: "./container/context/Dockerfile" } },
});

export default defineConfig({
  worker: {
    name: "rattle-demo",
    compatibilityDate: "2026-12-20",
    entrypoint,
    domains: ["rattle.andernet.dev"],
    observability: { enabled: true },
    assets: {
      // /glossary serves glossary.html; unknown paths get 404.html. Only /api/* runs the Worker.
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      CHECKER: bindings.durableObject({ worker: "rattle-demo", exportName: "Checker" }),
      // Per visitor and Cloudflare location: 20 checks a minute. The namespace is any number
      // unique within the account.
      CHECKS: bindings.rateLimit({ namespace: "7701", simple: { limit: 20, period: 60 } }),
      // The game's rounds are small fixed files, and a classroom shares one address: 90 a minute.
      PLAYS: bindings.rateLimit({ namespace: "7702", simple: { limit: 90, period: 60 } }),
    },
    exports: {
      Checker: exports.durableObject({ storage: "sqlite", container: checker }),
    },
  },
  containers: [checker],
});
