//! A round: the rule and its claim, the bet, the guesses, and the referee's verdict.

use std::collections::BTreeMap;

use std::time::Duration;

use leptos::ev::{FocusEvent, SubmitEvent};
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::Value;
use wasm_bindgen::JsCast;

use super::drawings::{Crack, Flame, Shield};
use super::{Act, RoundData, Store};
use crate::api::{self, Claim, Failure};
use crate::art::picture;
use crate::fx::{self, sim::Burst};
use crate::rules::{Bet, TRIES, describe_track, flame_size, parse_guess, score_round, track_states};
use crate::state::RoundResult;
use crate::story::{Mark, Outcome, Story, Tone, outcome, story};

/// What the player is doing in the round.
#[derive(Clone, Copy, PartialEq)]
enum Phase {
    Betting,
    Guessing,
    Result,
}

#[component]
pub fn RoundScreen() -> impl IntoView {
    let store = expect_context::<Store>();
    let index = Memo::new(move |_| store.game.with(|g| g.index));
    let phase = Memo::new(move |_| {
        store.game.with(|g| match (&g.round.result, g.round.bet) {
            (Some(_), _) => Phase::Result,
            (None, Some(Bet::Break)) => Phase::Guessing,
            (None, _) => Phase::Betting,
        })
    });
    // What the finished round shows, once it is finished.
    let told = Memo::new(move |_| store.game.with(|g| g.round.result.as_ref().map(|r| story(r.outcome))));
    let mark = Memo::new(move |_| told.get().and_then(|t| t.mark));
    // The round whose texts are showing. It follows the game's round through a view
    // transition, so it can be a frame behind, or more in a slow browser; nothing can be
    // pressed in that time, because the quiet time after a change of round has started. The
    // texts change in place: the title keeps the focus it was given when the round changed,
    // and the quiet time is not started again, so a press after it counts.
    let showing = RwSignal::new(index.get_untracked());
    Effect::new(move |_| {
        let now = index.get();
        if now != showing.get_untracked() {
            store.morph(move || showing.set(now));
        }
    });
    view! {
        <Hud />
        {move || {
            let round = store.round_at(showing.get());
            view! {
                <div class="round-head">
                    // The drawings in art/ are the only markup the game sets as markup.
                    <span class="picture" aria-hidden="true" data-picture=round.picture.clone() inner_html=picture(&round.picture).unwrap_or_default()></span>
                    <h2 tabindex="-1" id="game-title">{round.title.clone()}</h2>
                </div>
                <p>{round.story.clone()}</p>
                <pre class="code rule">{round.code.clone()}</pre>
                // Once AnTT has ruled, the claim's card shows it: a crack if the claim was
                // refused, a shield if it was proved. A wrong bet shakes the card.
                <p class="claim" class:shake={move || told.get().is_some_and(|t| t.wrong_bet)} data-mark=move || mark.get().map(Mark::key)>
                    <span class="label">"The claim"</span>
                    {round.claim.clone()}
                    {move || {
                        mark.get().map(|mark| match mark {
                            Mark::Crack => view! { <Crack /> }.into_any(),
                            Mark::Shield => view! { <Shield /> }.into_any(),
                        })
                    }}
                </p>
                {move || match phase.get() {
                    Phase::Result => view! { <Reveal round=round.clone() /> }.into_any(),
                    Phase::Betting => view! {
                        <div class="bets">
                            <Act action="bet-true" label="Always true" class="primary" on_press=move || referee(store, None) />
                            <Act action="bet-break" label="I can break it" class="primary alt" on_press=move || choose_break(store) />
                        </div>
                        <Told />
                        <Problem />
                    }
                    .into_any(),
                    Phase::Guessing => view! {
                        <Miss round=round.clone() />
                        <Told />
                        <GuessForm round=round.clone() />
                        <Problem />
                    }
                    .into_any(),
                }}
            }
        }}
        <StartOver />
    }
}

/// What is above a round: the progress track, where the player is, and their score.
#[component]
fn Hud() -> impl IntoView {
    let store = expect_context::<Store>();
    let rounds = store.len();
    let index = Memo::new(move |_| store.game.with(|g| g.index));
    let score = Memo::new(move |_| store.game.with(|g| g.score));
    let streak = Memo::new(move |_| store.game.with(|g| g.streak));
    let squares = Memo::new(move |_| store.game.with(|g| g.squares.clone()));
    // The points this round won, while its result is showing.
    let gain = Memo::new(move |_| store.game.with(|g| g.round.result.as_ref().map(|r| r.points).filter(|points| *points > 0)));
    view! {
        <div class="hud">
            <div class="track" role="img" aria-label=move || describe_track(&squares.get(), index.get(), rounds)>
                {move || {
                    track_states(&squares.get(), index.get(), rounds)
                        .into_iter()
                        .map(|state| view! { <span class="bar" data-state=state></span> })
                        .collect_view()
                }}
            </div>
            <p class="status">
                <span id="game-round">{move || format!("Round {} of {rounds}", index.get() + 1)}</span>
                <span class="score">
                    // The text is always the final score. Where motion is wanted, the style
                    // sheet draws a count-up over it from `--score`.
                    <span id="game-score" style=move || format!("--score: {}", score.get())>
                        "Score "
                        <span class="n">{move || score.get()}</span>
                    </span>
                    {move || gain.get().map(|points| view! { <span class="gain" aria-hidden="true">{format!("+{points}")}</span> })}
                </span>
                <span class="streak">
                    {move || format!("Streak {}", streak.get())}
                    {move || {
                        flame_size(streak.get()).map(|size| view! { <span class="flame" aria-hidden="true" data-size=size><Flame /></span> })
                    }}
                </span>
                {move || {
                    let best = store.best.get();
                    (best > 0).then(|| view! { <span class="dim">{format!("Best {best}")}</span> })
                }}
            </p>
        </div>
    }
}

/// The strip of three steps that says what the referee did: the bet, what AnTT did with it,
/// and the verdict. With no story yet, the referee is still being asked.
#[component]
fn Strip(bet: Bet, #[prop(optional)] told: Option<Story>) -> impl IntoView {
    let said = match bet {
        Bet::True => "Always true",
        Bet::Break => "I can break it",
    };
    let (line, did, verdict) = told.map_or(("checking", "Checking…", ""), |t| (t.line, t.did, t.verdict));
    // A miss has no stamp: the round goes on, and so does the verdict.
    let not_yet = told.is_some_and(|t| t.stamp.is_none());
    view! {
        // Safari takes "list" away from a list whose numbers the page draws itself; the role
        // puts it back.
        <ol class="strip" role="list">
            <li id="strip-bet">
                <span class="label">"Your bet"</span>
                <span class="said">{said}</span>
            </li>
            <li id="strip-did">
                <span class="label">"What AnTT did"</span>
                // A picture of every number a player could type. Its dots are not placed by value.
                <span class="numberline" aria-hidden="true" data-line=line>
                    <i class="fill"></i>
                    <i class="dot yours"></i>
                    <i class="dot theirs"></i>
                </span>
                <span class="said" role=told.is_none().then_some("status")>{did}</span>
            </li>
            <li id="strip-verdict" class:dim=not_yet>
                <span class="label">"The verdict"</span>
                <span class="said">{verdict}</span>
            </li>
        </ol>
    }
}

/// The strip while a round is still being played: "Checking…" while the referee is asked, and
/// after a miss, what AnTT did with the numbers that missed.
#[component]
fn Told() -> impl IntoView {
    let store = expect_context::<Store>();
    let missed = Memo::new(move |_| store.game.with(|g| g.round.miss.is_some()));
    move || match store.asking.get() {
        Some(bet) => Some(view! { <Strip bet=bet /> }.into_any()),
        None => missed.get().then(|| view! { <Strip bet=Bet::Break told=story(Outcome::Miss) /> }.into_any()),
    }
}

/// Why the last request to the referee failed.
#[component]
fn Problem() -> impl IntoView {
    let store = expect_context::<Store>();
    move || {
        store.problem.get().map(|problem| view! {
            <p class="outcome bad" id="game-error" role="alert" tabindex="-1">{problem}</p>
        })
    }
}

/// "Start over", which asks before it throws the score away.
#[component]
fn StartOver() -> impl IntoView {
    let store = expect_context::<Store>();
    let ask = move || {
        store.asking_restart.set(true);
        store.show(r#"[data-action="restart-no"]"#);
    };
    let keep_playing = move || {
        store.asking_restart.set(false);
        store.show(r#"[data-action="start-over"]"#);
    };
    move || {
        if store.asking_restart.get() {
            view! {
                <p class="restart" role="group" aria-label="Start over">
                    "Start over? You will lose this game's score. "
                    <Act action="restart-yes" label="Yes, start over" on_press=move || store.start() />
                    <Act action="restart-no" label="No, keep playing" on_press=keep_playing />
                </p>
            }
            .into_any()
        } else {
            view! { <p class="restart"><Act action="start-over" label="Start over" class="quiet" on_press=ask /></p> }.into_any()
        }
    }
}

/// After a guess that missed, with tries left.
#[component]
fn Miss(round: RoundData) -> impl IntoView {
    let store = expect_context::<Store>();
    let missed = Memo::new(move |_| store.game.with(|g| g.round.miss.clone().map(|numbers| (numbers, g.round.tries))));
    move || {
        missed.get().map(|(numbers, tries)| {
            let left = TRIES.saturating_sub(tries);
            let tried = describe(&round, Numbers::Typed(&numbers));
            view! {
                <p class="outcome mid" id="game-outcome" tabindex="-1" data-outcome=Outcome::Miss.key() data-tries=tries.to_string()>
                    <b>{story(Outcome::Miss).title}" "</b>
                    {format!("You tried {tried}. {left} {} left.", if left == 1 { "try" } else { "tries" })}
                </p>
            }
        })
    }
}

/// How long a phone's keyboard takes to open.
const KEYBOARD_OPENS: Duration = Duration::from_millis(300);

/// On a touch screen, brings a field that has just been focused to the middle of what is left
/// of the screen once the keyboard is open, so that the keyboard does not cover it.
fn keep_in_view(ev: FocusEvent) {
    let touch = window().match_media("(pointer: coarse)").ok().flatten().is_some_and(|m| m.matches());
    let Some(field) = ev.target().and_then(|t| t.dyn_into::<web_sys::Element>().ok()).filter(|_| touch) else { return };
    set_timeout(
        move || {
            // Only if the player is still in this field.
            if document().active_element().as_ref() == Some(&field) {
                let middle = web_sys::ScrollIntoViewOptions::new();
                middle.set_block(web_sys::ScrollLogicalPosition::Center);
                field.scroll_into_view_with_scroll_into_view_options(&middle);
            }
        },
        KEYBOARD_OPENS,
    );
}

/// The fields for the numbers that break the claim.
#[component]
fn GuessForm(round: RoundData) -> impl IntoView {
    let store = expect_context::<Store>();
    let tries = Memo::new(move |_| store.game.with(|g| g.round.tries));
    let submit = move |ev: SubmitEvent| {
        ev.prevent_default();
        if store.settled() {
            check(store);
        }
    };
    let change_bet = move || {
        store.update(|g| g.round.bet = None);
        store.field_errors.set(BTreeMap::new());
        store.problem.set(None);
        store.show(r#"[data-action="bet-true"]"#);
    };
    let fields = move || {
        let errors = store.field_errors.get();
        round
            .inputs
            .iter()
            .map(|input| {
                let id = format!("guess-{}", input.name);
                let error = errors.get(&input.name).cloned();
                let typed = store.game.with_untracked(|g| g.round.fields.get(&input.name).cloned().unwrap_or_default());
                let name = input.name.clone();
                view! {
                    <div class="field">
                        <label for=id.clone()>{input.label.clone()}</label>
                        <input
                            id=id.clone()
                            type="text"
                            // On a phone: the number keys, with "go" where "return" would be.
                            inputmode="numeric"
                            pattern="[0-9,]*"
                            enterkeyhint="go"
                            autocomplete="off"
                            size="9"
                            maxlength="9"
                            on:focus=keep_in_view
                            prop:value=typed
                            aria-invalid=error.as_ref().map(|_| "true")
                            aria-describedby=error.as_ref().map(|_| format!("{id}-error"))
                            on:input=move |ev| {
                                let typed = event_target_value(&ev);
                                store.update_quietly(|g| {
                                    g.round.fields.insert(name.clone(), typed);
                                });
                            }
                        />
                        {error.map(|error| view! { <span class="field-error" id=format!("{id}-error")>{error}</span> })}
                    </div>
                }
            })
            .collect_view()
    };
    view! {
        <form class="guess" novalidate on:submit=submit>
            <p>"Type numbers that break the claim:"</p>
            // A miss shakes the fields. They are the same element from one try to the next, so
            // every other miss adds "again", which starts the shake over (see arcade.css).
            {move || view! { <div class="fields" class:shake={tries.get() > 0} class:again={tries.get() > 0 && tries.get() % 2 == 0}>{fields()}</div> }}
            <p class="actions">
                <button type="submit" class="primary" data-action="check" disabled=move || store.busy()>"Check it"</button>
                {move || (tries.get() == 0).then(|| view! { <Act action="change-bet" label="Change my bet" on_press=change_bet /> })}
            </p>
        </form>
    }
}

/// A finished round: the verdict, the numbers, the why, and the round's AnTT file.
#[component]
fn Reveal(round: RoundData) -> impl IntoView {
    let store = expect_context::<Store>();
    let shown = store.game.with_untracked(|g| {
        g.round.result.clone().map(|r| (r, g.round.bet.unwrap_or(Bet::True), g.round.tries, g.index + 1 >= store.len()))
    });
    let Some((result, bet, tries, last)) = shown else { return ().into_any() };
    let told = story(result.outcome);
    let (tone, tone_class) = match told.tone {
        Tone::Good => ("good", "outcome good"),
        Tone::Bad => ("bad", "outcome bad"),
        Tone::Mid => ("mid", "outcome mid"),
    };
    let points = if result.points > 0 { format!("+{} points", result.points) } else { "No points".to_string() };
    let missed = result.outcome == Outcome::OutOfTries;
    let line = |label: &'static str, numbers: String| view! { <p><span class="label">{label}</span>{numbers}</p> };
    let yours = result.guess.as_ref().map(|typed| line(if missed { "Your last try" } else { "Your numbers" }, describe(&round, Numbers::Typed(typed))));
    let antts = result.values.as_ref().map(|printed| line("AnTT's numbers", describe(&round, Numbers::Printed(printed))));
    // After three misses the verdict is about AnTT's numbers, so those come first.
    let numbers = if missed { (antts, yours) } else { (yours, antts) };
    view! {
        // The stamp only repeats the result line, so its words are drawn by the style sheet
        // and are not in the page's text.
        {told.stamp.map(|stamp| view! { <p class="stamp" aria-hidden="true" data-stamp=stamp data-tone=tone></p> })}
        <p class=tone_class id="game-outcome" tabindex="-1" data-outcome=result.outcome.key() data-tries=tries.to_string()>
            <b>{told.title}" "</b>
            <span class="points">{points}</span>
        </p>
        <Strip bet=bet told=told />
        {numbers.0}
        {numbers.1}
        <p class="why"><span class="label">"Why"</span>{result.why.clone()}</p>
        <details>
            <summary>"Show the real AnTT"</summary>
            <p class="dim">
                "This is the round's file. "
                <code>"claim"</code>
                " is what the referee proved or refused."
                {result.guess.is_some().then_some(" To check your numbers, it added a theorem at the end that says they break the claim.")}
            </p>
            <pre class="code">{result.source.clone()}</pre>
        </details>
        <p class="actions">
            <Act action="next" label=if last { "See your score" } else { "Next round" } class="primary" on_press=move || store.next() />
        </p>
    }
    .into_any()
}

/// Numbers to show beside their inputs' labels.
enum Numbers<'a> {
    /// The player's, in the order of the inputs.
    Typed(&'a [u32]),
    /// AnTT's, by input name.
    Printed(&'a BTreeMap<String, Value>),
}

/// "Health = 3, Damage = 5". AnTT prints a value for every input of the rounds here
/// (demo/game/check.sh makes sure), so "not shown" is only for a reply that lacks one.
fn describe(round: &RoundData, numbers: Numbers) -> String {
    let said: Vec<String> = round
        .inputs
        .iter()
        .enumerate()
        .map(|(i, input)| {
            let n = match &numbers {
                Numbers::Typed(typed) => typed.get(i).map(u32::to_string),
                Numbers::Printed(printed) => match printed.get(&input.name) {
                    Some(Value::Number(n)) => Some(n.to_string()),
                    Some(Value::String(s)) => Some(s.clone()),
                    _ => None,
                },
            };
            format!("{} = {}", input.label, n.as_deref().unwrap_or("not shown"))
        })
        .collect();
    said.join(", ")
}

fn choose_break(store: Store) {
    store.update(|g| g.round.bet = Some(Bet::Break));
    store.problem.set(None);
    store.show(format!("#guess-{}", store.round().inputs[0].name));
}

/// Reads the guess fields, and puts the numbers to the referee if every field holds one.
fn check(store: Store) {
    if store.asking.get_untracked().is_some() {
        return;
    }
    let round = store.round();
    let mut numbers = Vec::new();
    let mut errors = BTreeMap::new();
    store.game.with_untracked(|g| {
        for input in &round.inputs {
            match parse_guess(g.round.fields.get(&input.name).map_or("", String::as_str)) {
                Some(n) => numbers.push(n),
                None => {
                    errors.insert(input.name.clone(), "A whole number from 0 to 1,000,000".to_string());
                }
            }
        }
    });
    let wrong = round.inputs.iter().find(|input| errors.contains_key(&input.name)).map(|input| input.name.clone());
    store.field_errors.set(errors);
    match wrong {
        Some(name) => store.show(format!("#guess-{name}")),
        None => referee(store, Some(numbers)),
    }
}

/// Puts the bet, and the guess if there is one, to the referee, and scores the answer.
fn referee(store: Store, guess: Option<Vec<u32>>) {
    if store.asking.get_untracked().is_some() {
        return;
    }
    let round = store.round();
    let bet = if guess.is_some() { Bet::Break } else { Bet::True };
    // A try is counted only once the referee has answered.
    let tries = store.game.with_untracked(|g| g.round.tries) + u8::from(guess.is_some());
    store.asking.set(Some(bet));
    store.problem.set(None);
    spawn_local(async move {
        let answer = api::play(&round.id, guess.as_deref(), tries >= TRIES).await;
        store.asking.set(None);
        let reply = match answer {
            Ok(reply) => reply,
            Err(failure) => {
                store.problem.set(Some(match failure {
                    Failure::TooMany => "That was a lot of checks in a minute. Wait a moment, then try again.",
                    Failure::NoAnswer => "The referee didn't answer. Try again.",
                }));
                return store.show("#game-error");
            }
        };
        let holds = reply.claim == Claim::Proved;
        let broke = reply.guess.as_deref() == Some("right");
        let what = outcome(holds, bet, broke, tries);
        store.update(|g| {
            g.round.bet = Some(bet);
            g.round.tries = tries;
            if what == Outcome::Miss {
                g.round.miss = guess; // the round goes on
                return;
            }
            let scored = score_round(holds, bet, tries, broke, g.streak);
            g.round.result = Some(RoundResult {
                outcome: what,
                points: scored.points,
                guess,
                values: reply.values,
                why: reply.why.unwrap_or_default(),
                source: reply.source.unwrap_or_default(),
            });
            g.score += scored.points;
            g.streak = scored.streak;
            g.squares.push(scored.square);
        });
        store.show("#game-outcome");
        if what != Outcome::Miss {
            store.drawn(move || land(story(what)));
        }
    });
}

/// A verdict lands: the grid pulses, sparks fly off the stamp, and a refused claim's card
/// sheds shards from its crack.
fn land(told: Story) {
    let find = |selector: &str| document().query_selector(selector).ok().flatten();
    fx::with(|fx| {
        fx.pulse(told.tone);
        if let Some(stamp) = find("#game .stamp") {
            fx.burst(Burst::Sparks, &stamp);
        }
        if told.mark == Some(Mark::Crack) {
            if let Some(crack) = find("#game .claim .crack") {
                fx.burst(Burst::Shards, &crack);
            }
        }
    });
}
