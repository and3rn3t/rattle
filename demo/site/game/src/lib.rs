//! Proof or Bust: the game at /game, written in Rust and compiled to WebAssembly.
//!
//! The modules with no page code (`rules`, `story`, `perf`, `fx::sim`) hold everything that
//! can be decided without a browser, and are tested with `cargo test`.

pub mod art;
pub mod fx;
pub mod perf;
pub mod rules;
pub mod story;

use wasm_bindgen::prelude::*;

/// Runs when the page has loaded the game.
#[wasm_bindgen(start)]
pub fn start() {}
