//! What each outcome of a round shows: its title, its stamp, the mark on the claim's card, and
//! the three-step strip that says what the referee did. No page code: the page draws this.
//!
//! Every sentence here must be true in every case its outcome covers, because it is all a
//! player is told about what AnTT did.

use serde::{Deserialize, Serialize};

use crate::rules::{Bet, TRIES};

/// How a round stands after the referee's reply.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Outcome {
    /// Bet "always true", and AnTT proved the claim.
    Proved,
    /// Bet "I can break it", but AnTT proved the claim.
    NotBroken,
    /// Bet "always true", but AnTT refused the claim.
    Busted,
    /// The player's numbers break the claim.
    BrokeIt,
    /// The claim breaks, but not with these numbers, and there are tries left.
    Miss,
    /// The claim breaks, and the last try missed too.
    OutOfTries,
}

impl Outcome {
    /// The value of `data-outcome` in the page.
    pub fn key(self) -> &'static str {
        match self {
            Outcome::Proved => "proved",
            Outcome::NotBroken => "not-broken",
            Outcome::Busted => "busted",
            Outcome::BrokeIt => "broke-it",
            Outcome::Miss => "miss",
            Outcome::OutOfTries => "out-of-tries",
        }
    }
}

/// The outcome of a bet, from the referee's reply.
///
/// `holds`: AnTT proved the claim. `broke`: the player's numbers break it. `tries`: guesses
/// made so far, counting this one.
pub fn outcome(holds: bool, bet: Bet, broke: bool, tries: u8) -> Outcome {
    match (holds, bet) {
        (true, Bet::True) => Outcome::Proved,
        (true, Bet::Break) => Outcome::NotBroken,
        (false, Bet::True) => Outcome::Busted,
        (false, Bet::Break) if broke => Outcome::BrokeIt,
        (false, Bet::Break) if tries < TRIES => Outcome::Miss,
        (false, Bet::Break) => Outcome::OutOfTries,
    }
}

/// Whether the news is good for the player.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Tone {
    Good,
    Bad,
    Mid,
}

/// What is drawn on the claim's card once AnTT has ruled on the claim.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Mark {
    /// AnTT refused the claim.
    Crack,
    /// AnTT proved the claim.
    Shield,
}

impl Mark {
    /// The value of `data-mark` in the page.
    pub fn key(self) -> &'static str {
        match self {
            Mark::Crack => "crack",
            Mark::Shield => "shield",
        }
    }
}

/// Everything the page shows for an outcome.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Story {
    /// The result line's title.
    pub title: &'static str,
    pub tone: Tone,
    /// The stamp's words. A miss has no stamp: the round is not over.
    pub stamp: Option<&'static str>,
    pub mark: Option<Mark>,
    /// The bet was wrong, so the claim's card shakes.
    pub wrong_bet: bool,
    /// What the number line in step 2 shows: the value of its `data-line`.
    pub line: &'static str,
    /// Step 2: what AnTT did.
    pub did: &'static str,
    /// Step 3: the verdict.
    pub verdict: &'static str,
}

const ALWAYS: &str = "The claim is always true.";
const NOT_ALWAYS: &str = "The claim is not always true.";

pub fn story(o: Outcome) -> Story {
    use {Mark::*, Tone::*};
    let s = |title, tone, stamp, mark, wrong_bet, line, did, verdict| Story { title, tone, stamp, mark, wrong_bet, line, did, verdict };
    match o {
        Outcome::Proved => s(
            "Proved!", Good, Some("PROVED"), Some(Shield), false, "all",
            "AnTT checked every possible number at once. A test could only try some.", ALWAYS,
        ),
        Outcome::Busted => s(
            "Busted!", Bad, Some("BUSTED"), Some(Crack), true, "stopped",
            "The proof failed. AnTT found numbers that break the claim.", NOT_ALWAYS,
        ),
        Outcome::BrokeIt => s(
            "You broke it!", Good, Some("BROKEN"), Some(Crack), false, "yours-breaks",
            "AnTT put your numbers into the rule. They break the claim.", NOT_ALWAYS,
        ),
        Outcome::NotBroken => s(
            "Not broken.", Bad, Some("NOT BROKEN"), Some(Shield), true, "yours-safe-all",
            "Your numbers don't break it, and AnTT proved that no numbers do.", ALWAYS,
        ),
        Outcome::Miss => s(
            "It does break, but not with those numbers.", Mid, None, None, false, "yours-safe",
            "AnTT put your numbers into the rule. They don't break the claim.", "Not yet.",
        ),
        Outcome::OutOfTries => s(
            "Out of tries.", Mid, Some("OUT OF TRIES"), Some(Crack), false, "yours-safe-theirs",
            "Your numbers don't break it. AnTT found numbers that do.", NOT_ALWAYS,
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rules::Bet;

    #[test]
    fn outcomes_follow_the_bet_and_the_reply() {
        use {Bet::*, Outcome::*};
        assert_eq!(outcome(true, True, false, 0), Proved);
        assert_eq!(outcome(true, Break, false, 1), NotBroken);
        assert_eq!(outcome(false, True, false, 0), Busted);
        assert_eq!(outcome(false, Break, true, 2), BrokeIt);
        assert_eq!(outcome(false, Break, false, 1), Miss);
        assert_eq!(outcome(false, Break, false, 2), Miss);
        assert_eq!(outcome(false, Break, false, 3), OutOfTries);
        assert_eq!(
            [Proved, NotBroken, Busted, BrokeIt, Miss, OutOfTries].map(Outcome::key),
            ["proved", "not-broken", "busted", "broke-it", "miss", "out-of-tries"]
        );
    }

    #[test]
    fn each_outcome_tells_its_story() {
        use {Mark::*, Outcome::*, Tone::*};
        let always = "The claim is always true.";
        let not_always = "The claim is not always true.";
        let table = [
            (Proved, "Proved!", Good, Some("PROVED"), Some(Shield), false, "all",
             "AnTT checked every possible number at once. A test could only try some.", always),
            (Busted, "Busted!", Bad, Some("BUSTED"), Some(Crack), true, "stopped",
             "The proof failed. AnTT found numbers that break the claim.", not_always),
            (BrokeIt, "You broke it!", Good, Some("BROKEN"), Some(Crack), false, "yours-breaks",
             "AnTT put your numbers into the rule. They break the claim.", not_always),
            (NotBroken, "Not broken.", Bad, Some("NOT BROKEN"), Some(Shield), true, "yours-safe-all",
             "Your numbers don't break it, and AnTT proved that no numbers do.", always),
            (Miss, "It does break, but not with those numbers.", Mid, None, None, false, "yours-safe",
             "AnTT put your numbers into the rule. They don't break the claim.", "Not yet."),
            (OutOfTries, "Out of tries.", Mid, Some("OUT OF TRIES"), Some(Crack), false, "yours-safe-theirs",
             "Your numbers don't break it. AnTT found numbers that do.", not_always),
        ];
        for (o, title, tone, stamp, mark, wrong_bet, line, did, verdict) in table {
            let s = story(o);
            assert_eq!(
                (s.title, s.tone, s.stamp, s.mark, s.wrong_bet, s.line, s.did, s.verdict),
                (title, tone, stamp, mark, wrong_bet, line, did, verdict),
                "{o:?}"
            );
        }
    }
}
