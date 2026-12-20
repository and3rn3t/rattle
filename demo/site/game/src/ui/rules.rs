//! The rules card, shown before a game.

use leptos::prelude::*;

use super::drawings::Hops;
use super::{Act, Store};
use crate::rules::TRIES;

#[component]
pub fn Rules() -> impl IntoView {
    let store = expect_context::<Store>();
    let best = store.best.get_untracked();
    view! {
        <div class="card-box">
            <h2 tabindex="-1">"Before you start"</h2>
            <p>"Each round shows a rule from a game, and a claim about it. You bet:"</p>
            <ul>
                <li><b>"Always true"</b>": no numbers at all can break the claim."</li>
                <li><b>"I can break it"</b>{format!(": then you type numbers that break it. You get {TRIES} tries.")}</li>
            </ul>
            <p>"Two facts about numbers in these games:"</p>
            <ul>
                <li>"Every number is a whole number, and the smallest is 0. There are no negative numbers."</li>
                <li>"Taking away stops at 0. So 3 − 5 is 0, not −2."</li>
            </ul>
            <Hops />
            <p>"Breaking a claim on your first try scores the most. Three right bets in a row start a streak bonus."</p>
            {(best > 0).then(|| view! { <p class="dim">{format!("Your best score so far: {best}.")}</p> })}
            <p><Act action="start" label="Start" class="primary" on_press=move || store.start() /></p>
        </div>
    }
}
