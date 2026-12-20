//! The end screen: the score, the rank, and the row of squares to share.

use std::time::Duration;

use leptos::prelude::*;
use leptos::task::spawn_local;
use wasm_bindgen::{JsCast, JsValue};
use wasm_bindgen_futures::JsFuture;

use super::drawings::Badge;
use super::{Act, Store};
use crate::rules::{describe_squares, rank, share_text, stars};

/// Where the result to share has got to.
#[derive(Clone, Copy, PartialEq)]
enum Shared {
    NotYet,
    Copied,
    /// There is no clipboard here: the text is shown, to copy by hand.
    ByHand,
}

#[component]
pub fn End() -> impl IntoView {
    let store = expect_context::<Store>();
    let (total, squares) = store.game.with_untracked(|g| (g.score, g.squares.clone()));
    let record = store.best.get_untracked();
    // Each square is its own element, so that they can pop in one after another.
    let row = squares.iter().enumerate().map(|(i, s)| view! { <span style=format!("--i: {i}")>{s.emoji()}</span> }).collect_view();
    let text = StoredValue::new(share_text(&squares, total));
    let shared = RwSignal::new(Shared::NotYet);
    // A phone has a share sheet (Messages, AirDrop, Notes...); elsewhere the text is copied.
    let sheet = StoredValue::new_local(
        js_sys::Reflect::get(&window().navigator(), &"share".into()).ok().and_then(|share| share.dyn_into::<js_sys::Function>().ok()),
    );
    let copy = move || {
        // A share can fail after the player has left this screen (a sheet that was slow to
        // say no). Then there is no result to copy any more, and nothing to say it on.
        let Some(words) = text.try_get_value() else { return };
        spawn_local(async move {
            let clipboard = js_sys::Reflect::get(&window().navigator(), &"clipboard".into())
                .ok()
                .filter(|c| !c.is_undefined() && !c.is_null());
            let copied = match clipboard {
                Some(c) => JsFuture::from(c.unchecked_into::<web_sys::Clipboard>().write_text(&words)).await.is_ok(),
                None => false,
            };
            // The screen may have gone while the clipboard answered.
            if shared.try_set(if copied { Shared::Copied } else { Shared::ByHand }).is_some() {
                return;
            }
            if !copied {
                // Select the text once it is drawn.
                set_timeout(
                    || {
                        if let Ok(Some(share)) = document().query_selector("#game .share") {
                            share.unchecked_into::<web_sys::HtmlTextAreaElement>().select();
                        }
                    },
                    Duration::ZERO,
                );
            }
        });
    };
    let share = move || {
        let Some(sheet) = sheet.get_value() else { return copy() };
        spawn_local(async move {
            let what = js_sys::Object::new();
            let _ = js_sys::Reflect::set(&what, &"text".into(), &text.get_value().into());
            let opened = sheet.call1(&window().navigator(), &what).and_then(|sent| sent.dyn_into::<js_sys::Promise>());
            let failed = match opened {
                Ok(sent) => JsFuture::from(sent).await.err(),
                Err(error) => Some(error),
            };
            // A player who closes the sheet has not failed to share. Anything else has: copy.
            let closed = |error: &JsValue| js_sys::Reflect::get(error, &"name".into()).is_ok_and(|name| name == "AbortError");
            if failed.is_some_and(|error| !closed(&error)) {
                copy();
            }
        });
    };
    let label = if sheet.get_value().is_some() { "Share result" } else { "Copy result" };
    view! {
        <div class="card-box end">
            <h2 tabindex="-1">"Game over"</h2>
            <Badge stars=stars(total) />
            <p class="total" id="game-total">{format!("{total} points")}</p>
            <p class="rank" id="game-rank">{rank(total)}</p>
            <p class="squares" role="img" aria-label=describe_squares(&squares)>{row}</p>
            <p class="dim">
                "🟩 right, 🟨 right bet but the numbers missed, 🟥 wrong bet. "
                {if total >= record { "That is your best score.".to_string() } else { format!("Your best score is {record}.") }}
            </p>
            <p class="actions">
                {move || match shared.get() {
                    Shared::ByHand => {
                        view! { <textarea readonly rows="3" class="share" aria-label="Your result">{text.get_value()}</textarea> }.into_any()
                    }
                    Shared::Copied => view! { <Act action="copy" label="Copied!" on_press=copy /> }.into_any(),
                    Shared::NotYet => view! { <Act action="copy" label=label on_press=share /> }.into_any(),
                }}
                <Act action="again" label="Play again" class="primary" on_press=move || store.start() />
            </p>
            <p>
                "Every answer you saw was worked out by a real proof checker. "
                <a href="/playground">"Write a proof yourself in the playground"</a>
                ", or "
                <a href="/tour">"watch it catch a bug in a bank"</a>
                "."
            </p>
        </div>
    }
}
