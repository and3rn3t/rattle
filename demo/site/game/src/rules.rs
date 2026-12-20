//! The rules of Proof or Bust that need no page: scoring, ranks, and reading a guess.

use serde::{Deserialize, Serialize};

/// The largest number a player may type.
pub const MAX_GUESS: u32 = 1_000_000;
/// How many guesses a player gets at a claim they bet they can break.
pub const TRIES: u8 = 3;

const BROKE_IT: [u32; 3] = [200, 150, 125]; // points for breaking a claim on the first, second, third try
const RIGHT_BET: u32 = 100;
const STREAK_FROM: u32 = 3; // a right bet that is the third in a row, or later, earns the bonus
const STREAK_BONUS: u32 = 25;
const FLAME_GROWS_AT: u32 = 5;

/// From the best rank down: the score it starts at, and its name.
const RANKS: [(u32, &str); 5] = [
    (1650, "Bug Hunter"),
    (1300, "Exploit Expert"),
    (900, "Glitch Finder"),
    (450, "Rookie Tester"),
    (0, "Button Masher"),
];

/// A player's bet on a claim.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Bet {
    /// "Always true": no numbers break the claim.
    True,
    /// "I can break it".
    Break,
}

/// A finished round's square in the result row.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Square {
    /// A right bet (and, for a claim that breaks, numbers that broke it).
    Green,
    /// A right bet that the claim breaks, but three misses.
    Yellow,
    /// A wrong bet.
    Red,
}

impl Square {
    pub fn emoji(self) -> &'static str {
        match self {
            Square::Green => "🟩",
            Square::Yellow => "🟨",
            Square::Red => "🟥",
        }
    }

    /// The square's colour as a word, for the page's markup.
    pub fn key(self) -> &'static str {
        match self {
            Square::Green => "green",
            Square::Yellow => "yellow",
            Square::Red => "red",
        }
    }

    fn name(self) -> &'static str {
        match self {
            Square::Green => "right",
            Square::Yellow => "right bet, but the numbers missed",
            Square::Red => "wrong bet",
        }
    }
}

/// What a finished round earned.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Scored {
    pub points: u32,
    /// Right bets in a row, counting this round.
    pub streak: u32,
    pub square: Square,
}

/// Scores one finished round.
///
/// `holds`: whether AnTT proved the claim. `tries`: how many guesses the player made (1 to 3).
/// `broke`: whether one of them broke the claim. `streak`: right bets in a row before this round.
pub fn score_round(holds: bool, bet: Bet, tries: u8, broke: bool, streak: u32) -> Scored {
    let right = if holds { bet == Bet::True } else { bet == Bet::Break };
    if !right {
        return Scored { points: 0, streak: 0, square: Square::Red };
    }
    let base = if holds || !broke { RIGHT_BET } else { BROKE_IT[usize::from(tries.clamp(1, TRIES)) - 1] };
    let now = streak + 1;
    Scored {
        points: base + if now >= STREAK_FROM { STREAK_BONUS } else { 0 },
        streak: now,
        square: if holds || broke { Square::Green } else { Square::Yellow },
    }
}

/// The title for a final score.
pub fn rank(total: u32) -> &'static str {
    RANKS.iter().find(|(from, _)| total >= *from).map_or("Button Masher", |(_, name)| name)
}

/// The rank as a number of stars: 1 for the lowest rank, 5 for the best.
pub fn stars(total: u32) -> u8 {
    let above = RANKS.iter().take_while(|(from, _)| total < *from).count();
    (RANKS.len() - above) as u8
}

/// The result as text to share.
pub fn share_text(squares: &[Square], total: u32) -> String {
    let row: String = squares.iter().map(|s| s.emoji()).collect();
    format!("Proof or Bust: {total} points ({})\n{row}\nhttps://rattle.andernet.dev/game", rank(total))
}

/// A guess field's text as a whole number from 0 to `MAX_GUESS`, or `None` if it is not one.
/// Commas between the thousands are allowed: "1,000".
pub fn parse_guess(text: &str) -> Option<u32> {
    let t = text.trim();
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    let plain = digits(t) && t.len() <= 7;
    let groups: Vec<&str> = t.split(',').collect();
    let grouped = (2..=3).contains(&groups.len())
        && digits(groups[0])
        && groups[0].len() <= 3
        && groups[1..].iter().all(|g| g.len() == 3 && digits(g));
    if !plain && !grouped {
        return None;
    }
    let n: u32 = t.replace(',', "").parse().ok()?;
    (n <= MAX_GUESS).then_some(n)
}

/// The result row in words, for a screen reader.
pub fn describe_squares(squares: &[Square]) -> String {
    let said: Vec<String> = squares.iter().enumerate().map(|(i, s)| format!("Round {}: {}.", i + 1, s.name())).collect();
    said.join(" ")
}

/// The progress track's bars, one for each round: a finished round's colour, "now" for the
/// round at `index` while it is being played, and "todo" for the rest.
pub fn track_states(squares: &[Square], index: usize, rounds: usize) -> Vec<&'static str> {
    (0..rounds)
        .map(|i| match squares.get(i) {
            Some(square) => square.key(),
            None if i == index => "now",
            None => "todo",
        })
        .collect()
}

/// The progress track in words: the rounds played, the one being played (the round at
/// `index`, unless it is finished too), and how many are left.
pub fn describe_track(squares: &[Square], index: usize, rounds: usize) -> String {
    let mut said: Vec<String> = Vec::new();
    if !squares.is_empty() {
        said.push(describe_squares(squares));
    }
    let playing = squares.len() <= index && index < rounds;
    if playing {
        said.push(format!("Round {}: playing now.", index + 1));
    }
    match rounds.saturating_sub(squares.len() + usize::from(playing)) {
        0 => {}
        1 => said.push("1 round to go.".to_string()),
        n => said.push(format!("{n} rounds to go.")),
    }
    said.join(" ")
}

/// The flame beside the streak: none below the streak that starts the bonus, small from
/// there, and large from five right bets in a row.
pub fn flame_size(streak: u32) -> Option<&'static str> {
    match streak {
        s if s >= FLAME_GROWS_AT => Some("large"),
        s if s >= STREAK_FROM => Some("small"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Square::*;

    fn round(holds: bool, bet: Bet, tries: u8, broke: bool, streak: u32) -> Scored {
        score_round(holds, bet, tries, broke, streak)
    }

    #[test]
    fn a_right_always_true_scores_100() {
        assert_eq!(round(true, Bet::True, 1, false, 0), Scored { points: 100, streak: 1, square: Green });
    }

    #[test]
    fn trying_to_break_a_claim_that_holds_scores_0_and_ends_the_streak() {
        assert_eq!(round(true, Bet::Break, 1, false, 5), Scored { points: 0, streak: 0, square: Red });
    }

    #[test]
    fn always_true_on_a_claim_that_breaks_scores_0_and_ends_the_streak() {
        assert_eq!(round(false, Bet::True, 1, false, 5), Scored { points: 0, streak: 0, square: Red });
    }

    #[test]
    fn breaking_a_claim_scores_200_150_or_125_by_the_try() {
        assert_eq!([1, 2, 3].map(|tries| round(false, Bet::Break, tries, true, 0).points), [200, 150, 125]);
        assert_eq!(round(false, Bet::Break, 1, true, 0).square, Green);
    }

    #[test]
    fn three_misses_on_a_claim_that_breaks_still_score_100_with_a_yellow_square() {
        assert_eq!(round(false, Bet::Break, 3, false, 0), Scored { points: 100, streak: 1, square: Yellow });
    }

    #[test]
    fn the_third_right_bet_in_a_row_and_each_one_after_adds_25() {
        assert_eq!(round(true, Bet::True, 1, false, 2), Scored { points: 125, streak: 3, square: Green });
        assert_eq!(round(false, Bet::Break, 1, true, 7).points, 225);
        assert_eq!(round(true, Bet::True, 1, false, 1).points, 100);
    }

    #[test]
    fn a_perfect_game_of_four_claims_that_hold_and_six_that_break_scores_1800() {
        let (mut total, mut streak) = (0, 0);
        for holds in [true, false, false, true, false, true, false, true, false, false] {
            let r = score_round(holds, if holds { Bet::True } else { Bet::Break }, 1, !holds, streak);
            total += r.points;
            streak = r.streak;
        }
        assert_eq!(total, 1800);
    }

    #[test]
    fn ranks_change_at_450_900_1300_and_1650() {
        assert_eq!(
            [0, 449, 450, 899, 900, 1299, 1300, 1649, 1650, 1800].map(rank),
            ["Button Masher", "Button Masher", "Rookie Tester", "Rookie Tester", "Glitch Finder", "Glitch Finder",
             "Exploit Expert", "Exploit Expert", "Bug Hunter", "Bug Hunter"]
        );
    }

    #[test]
    fn a_guess_is_a_whole_number_from_0_to_1_000_000() {
        assert_eq!(
            ["", "-1", "1.5", "abc", "1000001", " 42 ", "0", "1000000", "1e3", "+5", "12 3"].map(parse_guess),
            [None, None, None, None, None, Some(42), Some(0), Some(1_000_000), None, None, None]
        );
    }

    #[test]
    fn the_result_to_share_has_the_score_the_rank_the_squares_and_the_address() {
        assert_eq!(
            share_text(&[Green, Red], 100),
            "Proof or Bust: 100 points (Button Masher)\n🟩🟥\nhttps://rattle.andernet.dev/game"
        );
    }

    #[test]
    fn a_guess_may_be_typed_with_commas_between_the_thousands() {
        assert_eq!(
            ["1,000", "1,000,000", "12,345", "1,00", ",5", "1,0000", "1,000,001", "1,,000"].map(parse_guess),
            [Some(1000), Some(1_000_000), Some(12_345), None, None, None, None, None]
        );
    }

    #[test]
    fn the_squares_are_described_in_words_for_a_screen_reader() {
        assert_eq!(
            describe_squares(&[Green, Yellow, Red]),
            "Round 1: right. Round 2: right bet, but the numbers missed. Round 3: wrong bet."
        );
    }

    #[test]
    fn stars_follow_the_ranks() {
        assert_eq!([0, 449, 450, 900, 1300, 1650, 1800].map(stars), [1, 1, 2, 3, 4, 5, 5]);
    }

    #[test]
    fn the_track_is_described_in_words() {
        assert_eq!(
            describe_track(&[Green, Red], 2, 10),
            "Round 1: right. Round 2: wrong bet. Round 3: playing now. 7 rounds to go."
        );
        assert_eq!(describe_track(&[], 0, 10), "Round 1: playing now. 9 rounds to go.");
        assert_eq!(
            describe_track(&[Green; 9], 9, 10),
            "Round 1: right. Round 2: right. Round 3: right. Round 4: right. Round 5: right. Round 6: right. \
             Round 7: right. Round 8: right. Round 9: right. Round 10: playing now."
        );
        assert_eq!(describe_track(&[Green; 8], 8, 10).rsplit_once(". ").unwrap().1, "1 round to go.");
        assert_eq!(describe_track(&[Yellow; 10], 9, 10), describe_squares(&[Yellow; 10]));
    }

    #[test]
    fn on_a_result_the_track_does_not_say_the_next_round_is_being_played() {
        assert_eq!(describe_track(&[Green, Red], 1, 10), "Round 1: right. Round 2: wrong bet. 8 rounds to go.");
        assert_eq!(describe_track(&[Green; 9], 8, 10).rsplit_once(". ").unwrap().1, "1 round to go.");
    }

    #[test]
    fn the_track_has_a_bar_for_each_round() {
        assert_eq!(track_states(&[Green, Yellow, Red], 3, 6), ["green", "yellow", "red", "now", "todo", "todo"]);
        assert_eq!(track_states(&[Green], 0, 3), ["green", "todo", "todo"], "on round 1's result");
        assert_eq!(track_states(&[], 0, 2), ["now", "todo"]);
        assert_eq!(track_states(&[Red, Red], 1, 2), ["red", "red"]);
    }

    #[test]
    fn the_flame_appears_at_a_streak_of_three_and_grows_at_five() {
        assert_eq!(
            [0, 2, 3, 4, 5, 9].map(flame_size),
            [None, None, Some("small"), Some("small"), Some("large"), Some("large")]
        );
    }
}
