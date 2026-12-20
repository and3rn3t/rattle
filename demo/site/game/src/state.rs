//! The game's state: where a player is, their score, and the round in play. It is kept in the
//! browser's session storage as JSON, so a reload returns to the same place. No page code.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::rules::{Bet, Square};
use crate::story::Outcome;

/// Which screen is showing.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Screen {
    Rules,
    Round,
    End,
}

/// A finished round: what happened, and what the referee sent to show.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RoundResult {
    pub outcome: Outcome,
    pub points: u32,
    /// The player's numbers, if they typed any.
    pub guess: Option<Vec<u32>>,
    /// AnTT's numbers that break the claim, by input name. A value AnTT did not print is null.
    pub values: Option<BTreeMap<String, Value>>,
    pub why: String,
    /// The round's AnTT file, as the referee checked it.
    pub source: String,
}

/// The round in play.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct Round {
    pub bet: Option<Bet>,
    /// Guesses made so far.
    pub tries: u8,
    /// What is typed in the guess fields, by input name.
    pub fields: BTreeMap<String, String>,
    /// The last guess, if it missed and there are tries left.
    pub miss: Option<Vec<u32>>,
    pub result: Option<RoundResult>,
}

/// A game.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Game {
    pub screen: Screen,
    /// The round in play, from 0.
    pub index: usize,
    pub score: u32,
    /// Right bets in a row.
    pub streak: u32,
    /// The finished rounds' squares.
    pub squares: Vec<Square>,
    pub round: Round,
}

impl Game {
    /// A new game, on the rules card.
    pub fn fresh() -> Game {
        Game { screen: Screen::Rules, index: 0, score: 0, streak: 0, squares: Vec::new(), round: Round::default() }
    }
}

/// The version of the saved form. The game's first version, in JavaScript, saved a bare game
/// with no version; that and any other form is not read.
const VERSION: u8 = 2;

#[derive(Serialize)]
struct Saving<'a> {
    v: u8,
    game: &'a Game,
}

#[derive(Deserialize)]
struct Saved {
    v: u8,
    game: Game,
}

/// A game as text to keep: `{"v":2,"game":{…}}`.
pub fn save(game: &Game) -> String {
    serde_json::to_string(&Saving { v: VERSION, game }).unwrap_or_default()
}

/// The game that `saved` holds, or a fresh one if it holds none that this code wrote for a
/// game of `rounds` rounds.
pub fn restore(saved: Option<&str>, rounds: usize) -> Game {
    saved
        .and_then(|text| serde_json::from_str::<Saved>(text).ok())
        .filter(|s| s.v == VERSION && s.game.index < rounds)
        .map_or_else(Game::fresh, |s| s.game)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_game_that_cannot_be_read_starts_fresh() {
        let saved = [
            None,
            Some(""),
            Some("null"),
            Some("{"),
            Some("[1,2]"),
            Some(r#"{"v":2}"#),
            Some(r#"{"v":2,"game":{"screen":"round","index":99,"score":0,"streak":0,"squares":[],"round":{}}}"#),
            // What the game's first version, in JavaScript, kept.
            Some(r#"{"screen":"round","index":2,"score":300,"streak":2,"squares":["🟩","🟩"],"round":{"bet":"break","tries":1,"fields":{},"miss":[99],"result":null}}"#),
        ];
        for s in saved {
            assert!(restore(s, 10) == Game::fresh(), "{s:?}");
        }
    }

    #[test]
    fn a_saved_game_comes_back() {
        let mut g = Game::fresh();
        g.screen = Screen::Round;
        g.index = 4;
        g.score = 500;
        g.squares = vec![Square::Green, Square::Red];
        g.round.bet = Some(Bet::Break);
        g.round.miss = Some(vec![3, 5]);
        g.round.fields.insert("xp".into(), "12".into());
        assert!(restore(Some(&save(&g)), 10) == g);
        assert!(save(&g).starts_with(r#"{"v":2,"game":{"#));
    }

    #[test]
    fn a_saved_game_past_the_last_round_starts_fresh() {
        let mut g = Game::fresh();
        g.index = 10;
        assert!(restore(Some(&save(&g)), 10) == Game::fresh());
        g.index = 9;
        assert!(restore(Some(&save(&g)), 10) == g);
    }
}
