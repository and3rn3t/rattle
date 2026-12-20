//! The page, drawn with Leptos: ordinary page elements inside `#game`, so that the keyboard,
//! a screen reader and the browser test all work on it.
//!
//! The game's state is one signal, `Store::game`. Each part of the page reads the piece of
//! it that it shows through a memo, so a change redraws only what it changes.

mod drawings;
mod end;
mod round;
mod rules;

use std::collections::BTreeMap;

use leptos::mount::mount_to;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde::Deserialize;
use wasm_bindgen::prelude::*;
use web_sys::HtmlElement;

use crate::api;
use crate::fx::{self, Fx, sim::Burst};
use crate::rules::{Bet, stars};
use crate::state::{Game, Round, Screen, restore, save};

/// This game, in session storage.
const SAVED: &str = "proof-or-bust";
/// The best score, in local storage.
const BEST: &str = "proof-or-bust:best";
/// After the screen changes, presses are ignored for this long, so that the second tap of a
/// double tap does not press whatever has just appeared under the finger.
const QUIET_MS: f64 = 400.0;

/// One number a player types to break a round's claim.
#[derive(Clone, Debug, Deserialize)]
pub struct Input {
    pub name: String,
    pub label: String,
}

/// What the page holds of a round: its texts, and nothing about its answer.
#[derive(Clone, Debug, Deserialize)]
pub struct RoundData {
    pub id: String,
    pub picture: String,
    pub title: String,
    pub story: String,
    pub code: String,
    pub claim: String,
    pub inputs: Vec<Input>,
}

/// Everything the page shows, shared by its parts.
#[derive(Clone, Copy)]
pub struct Store {
    rounds: StoredValue<Vec<RoundData>>,
    pub game: RwSignal<Game>,
    /// The bet that the referee is being asked about, while a request is running.
    pub asking: RwSignal<Option<Bet>>,
    /// Why the last request failed.
    pub problem: RwSignal<Option<&'static str>>,
    /// What is wrong with a guess field, by input name.
    pub field_errors: RwSignal<BTreeMap<String, String>>,
    /// "Start over?" is showing.
    pub asking_restart: RwSignal<bool>,
    /// The best score so far, or 0.
    pub best: RwSignal<u32>,
    quiet_until: StoredValue<f64>,
}

impl Store {
    fn new(rounds: Vec<RoundData>) -> Store {
        let saved = session().and_then(|s| s.get_item(SAVED).ok().flatten());
        let game = restore(saved.as_deref(), rounds.len());
        let best = local().and_then(|s| s.get_item(BEST).ok().flatten()).and_then(|b| b.parse().ok()).unwrap_or(0);
        Store {
            rounds: StoredValue::new(rounds),
            game: RwSignal::new(game),
            asking: RwSignal::new(None),
            problem: RwSignal::new(None),
            field_errors: RwSignal::new(BTreeMap::new()),
            asking_restart: RwSignal::new(false),
            best: RwSignal::new(best),
            quiet_until: StoredValue::new(0.0),
        }
    }

    /// Whether a request to the referee is running.
    pub fn busy(&self) -> bool {
        self.asking.get().is_some()
    }

    /// How many rounds a game has.
    pub fn len(&self) -> usize {
        self.rounds.with_value(Vec::len)
    }

    /// A round's texts.
    pub fn round_at(&self, index: usize) -> RoundData {
        self.rounds.with_value(|r| r[index.min(r.len() - 1)].clone())
    }

    /// The round in play.
    pub fn round(&self) -> RoundData {
        self.round_at(self.game.with_untracked(|g| g.index))
    }

    /// Changes the game, and keeps it for a reload.
    pub fn update(&self, change: impl FnOnce(&mut Game)) {
        self.game.update(change);
        self.keep();
    }

    /// Changes the game without redrawing anything: for what is typed in a field, which the
    /// field already shows.
    pub fn update_quietly(&self, change: impl FnOnce(&mut Game)) {
        self.game.update_untracked(change);
        self.keep();
    }

    // A full or blocked store only costs the reload.
    fn keep(&self) {
        if let Some(store) = session() {
            let _ = store.set_item(SAVED, &self.game.with_untracked(save));
        }
    }

    /// Keeps a score if it is the best so far. A browser can refuse storage; then there is no
    /// best score to show or keep.
    pub fn keep_best(&self, score: u32) {
        let Some(store) = local() else { return };
        if score > self.best.get_untracked() && store.set_item(BEST, &score.to_string()).is_ok() {
            self.best.set(score);
        }
    }

    /// Whether presses count yet.
    pub fn settled(&self) -> bool {
        now() >= self.quiet_until.get_value()
    }

    /// After a change to the screen: starts the quiet time, and moves the keyboard's focus to
    /// `selector` (inside the game) as soon as the change is drawn.
    pub fn show(&self, selector: impl Into<String>) {
        self.quiet_until.set_value(now() + QUIET_MS);
        let selector = format!("#game {}", selector.into());
        self.drawn(move || {
            if let Ok(Some(found)) = document().query_selector(&selector) {
                let _ = found.unchecked_into::<HtmlElement>().focus();
            }
        });
    }

    /// Runs `then` as soon as the change just made to the game is on the page.
    ///
    /// Leptos draws a change in a microtask that is already waiting, so a microtask asked for
    /// now runs after it: with the change on the page, and before the browser takes the next
    /// key or tap. A timer would be too late for moving the focus: a Tab pressed before it
    /// fired would move the focus, and then lose it again.
    pub fn drawn(&self, then: impl FnOnce() + 'static) {
        spawn_local(async move {
            let _ = wasm_bindgen_futures::JsFuture::from(js_sys::Promise::resolve(&JsValue::UNDEFINED)).await;
            then();
        });
    }

    /// Starts a game at round 1.
    pub fn start(&self) {
        self.update(|g| *g = Game { screen: Screen::Round, ..Game::fresh() });
        self.clear_round();
        self.show("#game-title");
    }

    /// Moves on from a result: to the next round, or to the end screen after the last.
    pub fn next(&self) {
        let last = self.game.with_untracked(|g| g.index + 1 >= self.len());
        if last {
            let score = self.game.with_untracked(|g| g.score);
            // Confetti, once, for the top rank or a new best score.
            let cheer = stars(score) == 5 || score > self.best.get_untracked();
            self.keep_best(score);
            self.update(|g| g.screen = Screen::End);
            if cheer {
                self.drawn(|| {
                    if let Ok(Some(badge)) = document().query_selector("#game .badge") {
                        fx::with(|fx| fx.burst(Burst::Confetti, &badge));
                    }
                });
            }
            return self.show("h2");
        }
        self.update(|g| {
            g.index += 1;
            g.round = Round::default();
        });
        self.clear_round();
        self.show("#game-title");
    }

    /// Draws a change of round as a view transition, where the browser has them and motion is
    /// wanted: the title, the picture and the claim's card then slide and cross-fade to the
    /// new ones. Elsewhere `change` is made at once.
    ///
    /// A transition takes its picture of the old page first, so `change` runs a frame later.
    /// The game's state, its score line and its buttons never wait for that: only the drawing
    /// of the round's own texts goes through here (see `RoundScreen`).
    pub fn morph(&self, change: impl FnOnce() + 'static) {
        let page = document();
        let start = js_sys::Reflect::get(&page, &"startViewTransition".into()).ok().and_then(|f| f.dyn_into::<js_sys::Function>().ok());
        let Some(start) = start.filter(|_| !reduced_motion()) else { return change() };
        let change = std::rc::Rc::new(std::cell::Cell::new(Some(change)));
        let later = change.clone();
        let update = Closure::once_into_js(move || {
            if let Some(change) = later.take() {
                change();
            }
            // The transition takes its picture of the new page when this settles: after the
            // microtask in which Leptos draws the change.
            js_sys::Promise::new(&mut |drawn, _| {
                let _ = window().set_timeout_with_callback(&drawn);
            })
        });
        match start.call1(&page, &update) {
            // A transition that is cut short rejects its promises; that is not an error here.
            Ok(transition) => {
                for name in ["ready", "finished", "updateCallbackDone"] {
                    if let Ok(promise) = js_sys::Reflect::get(&transition, &name.into()).and_then(|p| p.dyn_into::<js_sys::Promise>()) {
                        IGNORE.with(|ignore| {
                            let _ = promise.catch(ignore);
                        });
                    }
                }
            }
            Err(_) => {
                if let Some(change) = change.take() {
                    change();
                }
            }
        }
    }

    fn clear_round(&self) {
        self.field_errors.set(BTreeMap::new());
        self.asking_restart.set(false);
        self.problem.set(None);
    }
}

fn session() -> Option<web_sys::Storage> {
    window().session_storage().ok().flatten()
}

fn local() -> Option<web_sys::Storage> {
    window().local_storage().ok().flatten()
}

thread_local! {
    /// Takes a promise's rejection and does nothing with it.
    static IGNORE: Closure<dyn FnMut(JsValue)> = Closure::new(|_| {});
}

/// Whether the visitor has asked for less motion.
pub fn reduced_motion() -> bool {
    window().match_media("(prefers-reduced-motion: reduce)").ok().flatten().is_some_and(|query| query.matches())
}

fn now() -> f64 {
    window().performance().map_or(0.0, |p| p.now())
}

/// A button of the game. It is off while the referee is asked, and ignores a press in the
/// quiet time after the screen changes.
#[component]
fn Act(
    /// The button's `data-action`.
    action: &'static str,
    label: &'static str,
    #[prop(optional)] class: &'static str,
    on_press: impl Fn() + 'static,
) -> impl IntoView {
    let store = expect_context::<Store>();
    view! {
        <button
            type="button"
            class=class
            data-action=action
            disabled=move || store.busy()
            on:click=move |_| {
                if store.settled() {
                    on_press()
                }
            }
        >
            {label}
        </button>
    }
}

/// The game: the stage, and in it the screen for where the player is.
#[component]
fn App() -> impl IntoView {
    let store = expect_context::<Store>();
    let screen = Memo::new(move |_| store.game.with(|g| g.screen));
    view! {
        <div class="stage">
            <div class="screen">
                {move || match screen.get() {
                    Screen::Rules => view! { <rules::Rules /> }.into_any(),
                    Screen::Round => view! { <round::RoundScreen /> }.into_any(),
                    Screen::End => view! { <end::End /> }.into_any(),
                }}
            </div>
        </div>
    }
}

/// Starts the game in the page's `#game`, with the rounds' texts from `#game-data`.
pub fn run() {
    std::panic::set_hook(Box::new(|info| web_sys::console::error_1(&info.to_string().into())));
    let page = document();
    let root = page.get_element_by_id("game").expect("the page has #game");
    let data = page.get_element_by_id("game-data").and_then(|d| d.text_content()).expect("the page has #game-data");
    let rounds: Vec<RoundData> = serde_json::from_str(&data).expect("#game-data holds the rounds");
    assert!(!rounds.is_empty(), "#game-data holds no round");
    root.set_inner_html(""); // "Loading the game…"
    mount_to(root.unchecked_into(), move || {
        provide_context(Store::new(rounds));
        view! { <App /> }
    })
    .forget();
    // The effects are decoration on the stage that Leptos has just drawn.
    if let Ok(Some(stage)) = page.query_selector("#game > .stage") {
        Fx::start(stage.unchecked_ref());
    }
    // Start a checker while the player reads the rules, so that the first answer is quick.
    spawn_local(api::warm());
}
