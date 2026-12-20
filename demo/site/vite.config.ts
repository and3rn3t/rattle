// Bundles src/worker.ts and serves public/ (the pages build.mjs writes) as its static assets.
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [cloudflare()] });
