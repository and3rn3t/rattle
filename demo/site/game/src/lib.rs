//! Proof or Bust: the game at /game, written in Rust and compiled to WebAssembly.
//!
//! The modules with no page code (`rules`, `story`, `state`, `perf`, `fx::sim`) hold everything
//! that can be decided without a browser, and are tested with `cargo test`. `ui` draws the
//! page with Leptos, and `api` asks the referee.

pub mod api;
pub mod art;
pub mod fx;
pub mod perf;
pub mod rules;
pub mod state;
pub mod story;
pub mod ui;

use wasm_bindgen::prelude::*;

/// Runs when the page has loaded the game.
#[wasm_bindgen(start)]
pub fn start() {
    ui::run();
}
