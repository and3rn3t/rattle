//! A round: the rule and its claim, the bet, the guesses, and the referee's verdict.

use std::collections::BTreeMap;

use leptos::ev::SubmitEvent;
use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::Value;

use super::drawings::Flame;
use super::{Act, RoundData, Store};
use crate::api::{self, Claim, Failure};
use crate::art::picture;
use crate::rules::{Bet, TRIES, describe_track, flame_size, parse_guess, score_round, track_states};
use crate::state::RoundResult;
use crate::story::{Outcome, Tone, outcome, story};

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
    // The round whose texts are showing. It follows the game's round through a view
    // transition, so it can be a frame behind; nothing can be pressed in that frame, because
    // the quiet time after a change of round has started.
    let showing = RwSignal::new(index.get_untracked());
    Effect::new(move |_| {
        let now = index.get();
        if now != showing.get_untracked() {
            store.morph(move || {
                showing.set(now);
                store.show("#game-title"); // the title that was focused has just been replaced
            });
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
                <p class="claim"><span class="label">"The claim"</span>{round.claim.clone()}</p>
                {move || match phase.get() {
                    Phase::Result => view! { <Reveal round=round.clone() /> }.into_any(),
                    Phase::Betting => view! {
                        <div class="bets">
                            <Act action="bet-true" label="Always true" class="primary" on_press=move || referee(store, None) />
                            <Act action="bet-break" label="I can break it" class="primary alt" on_press=move || choose_break(store) />
                        </div>
                        <Waiting />
                    }
                    .into_any(),
                    Phase::Guessing => view! {
                        <Miss round=round.clone() />
                        <GuessForm round=round.clone() />
                        <Waiting />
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

/// While the referee is asked, and why the last request failed.
#[component]
fn Waiting() -> impl IntoView {
    let store = expect_context::<Store>();
    view! {
        {move || {
            store.busy.get().then(|| view! {
                <p class="dim" role="status">"Asking the referee… The first answer in a while can take a few seconds."</p>
            })
        }}
        {move || {
            store.problem.get().map(|problem| view! {
                <p class="outcome bad" id="game-error" role="alert" tabindex="-1">{problem}</p>
            })
        }}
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

/// The fields for the numbers that break the claim.
#[component]
fn GuessForm(round: RoundData) -> impl IntoView {
    let store = expect_context::<Store>();
    let first_try = Memo::new(move |_| store.game.with(|g| g.round.tries == 0));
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
                            inputmode="numeric"
                            autocomplete="off"
                            size="9"
                            maxlength="9"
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
            <div class="fields">{fields}</div>
            <p class="actions">
                <button type="submit" class="primary" data-action="check" disabled=move || store.busy.get()>"Check it"</button>
                {move || first_try.get().then(|| view! { <Act action="change-bet" label="Change my bet" on_press=change_bet /> })}
            </p>
        </form>
    }
}

// What each result line says after its title. The strip takes this over in a later change.
fn explains(o: Outcome) -> &'static str {
    match o {
        Outcome::Proved => "AnTT checked every possible input at once, and the claim always holds.",
        Outcome::NotBroken => "Your numbers don't break it. Nothing does: AnTT proved the claim for every input.",
        Outcome::Busted => "The claim is not always true. AnTT refused to prove it, and found numbers that break it.",
        Outcome::BrokeIt => "AnTT worked the rule out with your numbers, and they break the claim.",
        Outcome::OutOfTries => "You were right that it breaks, though. Here are numbers that do it.",
        Outcome::Miss => "",
    }
}

/// A finished round: the verdict, the numbers, the why, and the round's AnTT file.
#[component]
fn Reveal(round: RoundData) -> impl IntoView {
    let store = expect_context::<Store>();
    let shown = store.game.with_untracked(|g| g.round.result.clone().map(|r| (r, g.round.tries, g.index + 1 >= store.len())));
    let Some((result, tries, last)) = shown else { return ().into_any() };
    let told = story(result.outcome);
    let tone = match told.tone {
        Tone::Good => "outcome good",
        Tone::Bad => "outcome bad",
        Tone::Mid => "outcome mid",
    };
    let points = if result.points > 0 { format!("+{} points", result.points) } else { "No points".to_string() };
    let missed = result.outcome == Outcome::OutOfTries;
    let line = |label: &'static str, numbers: String| view! { <p><span class="label">{label}</span>{numbers}</p> };
    let yours = result.guess.as_ref().map(|typed| line(if missed { "Your last try" } else { "Your numbers" }, describe(&round, Numbers::Typed(typed))));
    let antts = result.values.as_ref().map(|printed| line("AnTT's numbers", describe(&round, Numbers::Printed(printed))));
    // After three misses the verdict is about AnTT's numbers, so those come first.
    let numbers = if missed { (antts, yours) } else { (yours, antts) };
    view! {
        <p class=tone id="game-outcome" tabindex="-1" data-outcome=result.outcome.key() data-tries=tries.to_string()>
            <b>{told.title}" "</b>
            {explains(result.outcome)}
            " "
            <span class="points">{points}</span>
        </p>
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
    if store.busy.get_untracked() {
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
    if store.busy.get_untracked() {
        return;
    }
    let round = store.round();
    let bet = if guess.is_some() { Bet::Break } else { Bet::True };
    // A try is counted only once the referee has answered.
    let tries = store.game.with_untracked(|g| g.round.tries) + u8::from(guess.is_some());
    store.busy.set(true);
    store.problem.set(None);
    spawn_local(async move {
        let answer = api::play(&round.id, guess.as_deref(), tries >= TRIES).await;
        store.busy.set(false);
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
    });
}
