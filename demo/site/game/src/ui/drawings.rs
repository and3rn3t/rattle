//! The small drawings the game makes itself: the flame, the hops on the rules card, the
//! rank's badge, and the marks on a claim's card. All of them are decoration, hidden from screen readers; the words beside
//! them say the same.

use leptos::prelude::*;

/// The flame beside a streak.
#[component]
pub fn Flame() -> impl IntoView {
    view! {
        <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C13 6 18 8 18 14a6 6 0 0 1-12 0c0-3 1.5-4.5 3-6 0 2.5 1 3.5 2 3.5C11 8 10 5 12 2z" />
        </svg>
    }
}

/// On the card of a claim that AnTT refused: a crack from top to bottom, beside the words.
/// The drawing is stretched to the card's height.
#[component]
pub fn Crack() -> impl IntoView {
    view! {
        <span class="mark crack" aria-hidden="true">
            <svg viewBox="0 0 44 70" preserveAspectRatio="none">
                <path d="M40 0l-14 18 12 8-20 16 10 9-16 19" />
            </svg>
        </span>
    }
}

/// On the card of a claim that AnTT proved: a shield with a tick.
#[component]
pub fn Shield() -> impl IntoView {
    view! {
        <span class="mark shield" aria-hidden="true">
            <svg viewBox="0 0 24 24">
                <path d="M12 2 20 5v6c0 5-3.4 8.6-8 11-4.6-2.4-8-6-8-11V5z" />
                <path class="tick" d="M8 12l3 3 5-6" />
            </svg>
        </span>
    }
}

/// 3 − 5 on a number line: three hops to the left reach 0. The other two cannot be made:
/// they are drawn dashed, on the far side of a wall at 0.
#[component]
pub fn Hops() -> impl IntoView {
    // The line runs from 0 to 5; a number n is at x = 78 + 34 n.
    let x = |n: i32| 78 + 34 * n;
    let ticks = (0..=5)
        .map(|n| {
            view! {
                <line class="tick" x1=x(n).to_string() y1="50" x2=x(n).to_string() y2="57" />
                <text x=x(n).to_string() y="74">{n}</text>
            }
        })
        .collect_view();
    let hops = (0..5)
        .map(|k| {
            let class = if k < 3 { "hop" } else { "hop stopped" };
            view! { <path class=class style=format!("--i: {k}") d=format!("M{} 50q-17 -32 -34 0", x(3 - k)) /> }
        })
        .collect_view();
    view! {
        <div class="hops" aria-hidden="true">
            <svg viewBox="0 0 260 84">
                <line class="axis" x1=x(0).to_string() y1="50" x2="254" y2="50" />
                {ticks}
                {hops}
                <line class="wall" x1=x(0).to_string() y1="10" x2=x(0).to_string() y2="57" />
                <circle class="from" cx=x(3).to_string() cy="50" r="5" />
                <circle class="to" cx=x(0).to_string() cy="50" r="5" />
            </svg>
        </div>
    }
}

/// A five-pointed star's outline around a point.
fn star(cx: f32, cy: f32, r: f32) -> String {
    let points: Vec<String> = (0..10)
        .map(|i| {
            let reach = if i % 2 == 0 { r } else { r * 0.45 };
            let angle = -std::f32::consts::FRAC_PI_2 + i as f32 * std::f32::consts::PI / 5.0;
            format!("{:.1} {:.1}", cx + reach * angle.cos(), cy + reach * angle.sin())
        })
        .collect();
    format!("M{}Z", points.join("L"))
}

/// The rank's badge: a shield with five stars, as many lit as the rank has.
#[component]
pub fn Badge(stars: u8) -> impl IntoView {
    let row = (0..5u8)
        .map(|i| {
            let from_middle = (i as f32 - 2.0).abs();
            let class = if i < stars { "star lit" } else { "star" };
            view! { <path class=class style=format!("--i: {i}") d=star(22.0 + 14.0 * i as f32, 42.0 + 3.0 * from_middle, 6.5) /> }
        })
        .collect_view();
    view! {
        <span class="badge" aria-hidden="true" data-stars=stars.to_string()>
            <svg viewBox="0 0 100 100">
                <path class="shield" d="M50 6 88 20v30c0 22-16 36-38 44C28 86 12 72 12 50V20z" />
                {row}
            </svg>
        </span>
    }
}
