# The demo website

A website made from the demo kit's own pages, served at <https://rattle.andernet.dev> by Cloudflare Workers as static files. It adds no new claims: every page is a Markdown file under `demo/` (or `pages/` here), and "Watch it run" shows the real output of `demo/tour.sh`.

| Page | Made from |
|---|---|
| Home | [`pages/index.md`](pages/index.md) |
| Watch it run | [`pages/tour.md`](pages/tour.md), the ledger's files, and the tour's output |
| How it works | [`../HOW_IT_WORKS.md`](../HOW_IT_WORKS.md), with the diagram from [`pipeline.svg`](pipeline.svg) |
| Exercises | [`../exercises/README.md`](../exercises/README.md), then the exercise files and their solutions |
| Reading the output, Glossary, Run it yourself | [`../READING_OUTPUT.md`](../READING_OUTPUT.md), [`../GLOSSARY.md`](../GLOSSARY.md), [`../README.md`](../README.md) |

## Building it

```sh
demo/setup.sh          # once: builds AnTT, which the tour needs
demo/site/build.sh     # runs the tour, then writes the site to demo/site/dist/
```

`build.sh` needs Node.js. It stops on a link to a file that doesn't exist. Links to other files in the repository go to GitHub: to the repository that `origin` names, or `RATTLE_REPO` (owner/name), at `RATTLE_REF` (default `main`).

GitHub draws the Mermaid diagram in `HOW_IT_WORKS.md` itself, but the site shows a copy rendered ahead of time, in `pipeline.svg`. After changing the diagram, run `demo/site/render-diagram.sh`, which needs a Chrome or Chromium. The build refuses an SVG that is older than the diagram.

## Deploying it

The [Demo workflow](../../.github/workflows/demo.yml) builds the site on every pull request that touches `demo/`, and keeps it as an artifact named `demo-site`. On a push to `main`, it also deploys the site if the repository has a `CLOUDFLARE_API_TOKEN` secret. To set that up:

1. In the Cloudflare dashboard, create an API token from the **Edit Cloudflare Workers** template. Limit it to your account and to the `andernet.dev` zone.
2. In the repository's settings on GitHub, add it as the Actions secret `CLOUDFLARE_API_TOKEN`. If the token can see more than one account, also add the Actions variable `CLOUDFLARE_ACCOUNT_ID`.

To deploy by hand instead:

```sh
cd demo/site
npx cf auth login      # add --no-browser on a remote machine
npx cf deploy dist
```

[`cloudflare.config.ts`](cloudflare.config.ts) names the Worker `rattle-demo` and gives it the custom domain `rattle.andernet.dev`.
