#!/usr/bin/env bash
# Renders the Mermaid diagram in demo/HOW_IT_WORKS.md to demo/site/pipeline.svg, which the
# website shows (GitHub draws the diagram itself). Run it after changing the diagram: the
# build refuses an SVG that is older than the diagram. Needs Node and a Chrome or Chromium;
# set CHROME to its path if Puppeteer can't find one.
set -euo pipefail
cd "$(dirname "$0")"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node --input-type=module -e '
  import { diagramSource, sha256 } from "./build.mjs";
  import fs from "node:fs";
  const src = diagramSource();
  fs.writeFileSync(process.argv[1] + "/pipeline.mmd", src);
  fs.writeFileSync(process.argv[1] + "/sha", sha256(src));
' "$tmp"

chrome=${CHROME:-}
[[ -z $chrome && -x /opt/pw-browsers/chromium ]] && chrome=/opt/pw-browsers/chromium
if [[ -n $chrome ]]; then
  printf '{"executablePath": "%s", "args": ["--no-sandbox"]}\n' "$chrome" >"$tmp/puppeteer.json"
else
  echo '{"args": ["--no-sandbox"]}' >"$tmp/puppeteer.json"
fi

npx --yes @mermaid-js/mermaid-cli@11 -q -p "$tmp/puppeteer.json" -b transparent \
  -i "$tmp/pipeline.mmd" -o "$tmp/pipeline.svg"
{ echo "<!-- source sha256: $(cat "$tmp/sha") -->"; cat "$tmp/pipeline.svg"; echo; } >pipeline.svg
echo "wrote demo/site/pipeline.svg"
