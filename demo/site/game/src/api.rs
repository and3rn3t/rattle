//! The request to the referee: AnTT, on the server, behind `/api/play`.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{AbortController, Headers, RequestInit, Response};

/// How long to wait for the referee before giving up.
pub const ANSWER_WITHIN_MS: i32 = 30_000;

/// What AnTT said about a round's claim.
#[derive(Clone, Copy, PartialEq, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Claim {
    /// AnTT proved it: it holds for all numbers.
    Proved,
    /// AnTT refused it: some numbers break it.
    Broken,
}

/// The referee's reply.
#[derive(Clone, Debug, Deserialize)]
pub struct Reply {
    pub claim: Claim,
    /// Numbers that break the claim, by input name. Null for a value AnTT did not print.
    #[serde(default)]
    pub values: Option<BTreeMap<String, Value>>,
    /// "right" if the player's numbers break the claim, "wrong" if they don't.
    #[serde(default)]
    pub guess: Option<String>,
    #[serde(default)]
    pub why: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
}

/// Why there is no reply.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Failure {
    /// The server's limit on checks in a minute.
    TooMany,
    /// No answer, none in time, or one that cannot be read.
    NoAnswer,
}

/// Puts a bet to the referee: the round, the player's numbers if they typed any, and whether
/// this is their last try (the referee then sends the answer even after a miss).
pub async fn play(round: &str, guess: Option<&[u32]>, last: bool) -> Result<Reply, Failure> {
    let body = match guess {
        Some(numbers) => json!({ "round": round, "guess": numbers, "final": last }),
        None => json!({ "round": round }),
    };
    let window = web_sys::window().ok_or(Failure::NoAnswer)?;
    let giving_up = AbortController::new().map_err(|_| Failure::NoAnswer)?;
    let headers = Headers::new().map_err(|_| Failure::NoAnswer)?;
    headers.set("content-type", "application/json").map_err(|_| Failure::NoAnswer)?;
    let request = RequestInit::new();
    request.set_method("POST");
    request.set_headers(&headers);
    request.set_body(&JsValue::from_str(&body.to_string()));
    request.set_signal(Some(&giving_up.signal()));

    let give_up = Closure::once(move || giving_up.abort());
    let timer = window
        .set_timeout_with_callback_and_timeout_and_arguments_0(give_up.as_ref().unchecked_ref(), ANSWER_WITHIN_MS)
        .map_err(|_| Failure::NoAnswer)?;
    let answer = async {
        let response: Response = JsFuture::from(window.fetch_with_str_and_init("/api/play", &request))
            .await
            .map_err(|_| Failure::NoAnswer)?
            .unchecked_into();
        let text = match response.text() {
            Ok(reading) => JsFuture::from(reading).await.ok().and_then(|t| t.as_string()),
            Err(_) => None,
        };
        match text.and_then(|t| serde_json::from_str::<Reply>(&t).ok()) {
            Some(reply) if response.ok() => Ok(reply),
            _ if response.status() == 429 => Err(Failure::TooMany),
            _ => Err(Failure::NoAnswer),
        }
    }
    .await;
    window.clear_timeout_with_handle(timer);
    answer
}

/// Asks the server to start a checker while the player reads the rules, so that the first
/// answer is quick. Whether it worked does not matter.
pub async fn warm() {
    let Some(window) = web_sys::window() else { return };
    let request = RequestInit::new();
    request.set_method("POST");
    let _ = JsFuture::from(window.fetch_with_str_and_init("/api/warm", &request)).await;
}
