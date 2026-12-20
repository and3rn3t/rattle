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
use web_sys::HtmlInputElement;

/// Runs when the page has loaded the game.
#[wasm_bindgen(start)]
pub fn start() {
    ui::run();
    readout_switch();
}

/// Under the game, the page's "How this game is built" panel has a switch for the effects'
/// readout: frames a second, and how many particles are alive. This listens to it, if the
/// page has it.
fn readout_switch() {
    let page = web_sys::window().and_then(|window| window.document());
    let switch = page.and_then(|page| page.get_element_by_id("fx-readout-switch")).and_then(|found| found.dyn_into::<HtmlInputElement>().ok());
    let Some(switch) = switch else { return };
    let show = {
        let switch = switch.clone();
        move || fx::with(|fx| fx.set_readout(switch.checked()))
    };
    // A page that is reloaded can come back with the switch still on.
    show();
    let changed = Closure::<dyn FnMut()>::new(show).into_js_value();
    let _ = switch.add_event_listener_with_callback("change", changed.unchecked_ref());
}
