// The demo website: static files only, built into dist/ by build.sh.
// Deploy with `npx cf deploy dist` (see README.md).
import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "rattle-demo",
    compatibilityDate: "2026-12-20",
    domains: ["rattle.andernet.dev"],
    assets: {
      // /glossary serves glossary.html; unknown paths get 404.html.
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
    },
  },
});
