#!/usr/bin/env bash
# Compiles the game to WebAssembly and writes what the page loads to demo/site/game/pkg/:
# arcade_bg.wasm and arcade.js. demo/site/build.sh runs this, and build.mjs copies the two
# files beside the pages.
#
# Needs Rust (rustup installs the version and the target that rust-toolchain.toml names) and
# wasm-bindgen's command-line tool, in the same version as the wasm-bindgen crate in
# Cargo.lock. On Linux x86-64 the tool is downloaded into .tools/ if it is not on PATH.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
version=0.2.130
sha256=9687f3bb551b9f66f37ed32a40d7913a00f7962db653054e56857bc306c3227f

cd "$here"
cargo build --release --lib --target wasm32-unknown-unknown

is_ours() { [[ $("$1" --version 2>/dev/null) == "wasm-bindgen $version" ]]; }
tool=$here/.tools/wasm-bindgen
if is_ours wasm-bindgen; then
  tool=wasm-bindgen
elif ! is_ours "$tool"; then
  [[ $(uname -sm) == "Linux x86_64" ]] || {
    echo "game/build.sh: install wasm-bindgen $version: cargo install wasm-bindgen-cli --version $version" >&2
    exit 2
  }
  name=wasm-bindgen-$version-x86_64-unknown-linux-musl
  mkdir -p "$here/.tools"
  curl -fsSL -o "$here/.tools/$name.tar.gz" \
    "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/$version/$name.tar.gz"
  echo "$sha256  $here/.tools/$name.tar.gz" | sha256sum -c --quiet
  tar -xzf "$here/.tools/$name.tar.gz" -C "$here/.tools" --strip-components 1 "$name/wasm-bindgen"
  rm "$here/.tools/$name.tar.gz"
  is_ours "$tool" || { echo "game/build.sh: the downloaded wasm-bindgen does not run" >&2; exit 2; }
fi

rm -rf "$here/pkg"
"$tool" --target web --no-typescript --out-name arcade --out-dir "$here/pkg" \
  "$here/target/wasm32-unknown-unknown/release/proof_or_bust.wasm"
echo "game/build.sh: wrote $(cd "$here/pkg" && ls | tr '\n' ' ')to demo/site/game/pkg/"
