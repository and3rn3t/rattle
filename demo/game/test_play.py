"""Tests for play.py on fixed text: no AnTT needed. Run: python3 -m unittest test_play"""

import unittest

import play

SOURCE = "abbrev ok : ℕ → ℕ → Bool\nok price coins = true\n"

SUMMARY = "src/Round.antt: 3 declaration(s) admitted, 0 rejected, 0 with holes; all from the cache\n"

CLAIM_REFUSED = (
    "src/Round.antt:16:21: NoProofFound: in `claim`: change the statement, or bring in a hypothesis that rules"
    " out the values shown — `grind`: the goal does not follow.\n"
    "  The hypotheses hold, and the goal fails, where it asks for `ok price coins ≡ true`, at `ok price coins` ="
    " `false`, `price` = `1`, `leb price (coins + 1)` = `true`, `coins` = `0`, `coins - price` = `0`\n"
)

GUESS_REFUSED = (
    "src/Round.antt:26:9: TypeMismatch: in `guess`: expected type `ok 3 5 ≡ false`, but this has type"
    " `ok 3 5 ≡ ok 3 5`\n"
    "  computed as far as they go, the two types are `Path Bool true false` (expected) and `Path Bool true true`"
    " (found)\n"
)

INPUTS = ["price", "coins"]


class Compose(unittest.TestCase):
    def test_compose_without_guess_is_the_source(self):
        self.assertEqual(play.compose(SOURCE, None), SOURCE)

    def test_compose_adds_the_guess(self):
        self.assertTrue(play.compose(SOURCE, [6, 5]).endswith("guess : ok 6 5 ≡ false\nguess = refl\n"))
        self.assertTrue(play.compose(SOURCE, [6, 5]).startswith(SOURCE))


class Judge(unittest.TestCase):
    def test_judge_proved(self):
        self.assertEqual(play.judge(SUMMARY, 0, INPUTS, False), {"claim": "proved", "values": None, "guess": None})

    def test_judge_broken_reads_values(self):
        got = play.judge(CLAIM_REFUSED + SUMMARY, 1, INPUTS, False)
        self.assertEqual(got, {"claim": "broken", "values": {"price": 1, "coins": 0}, "guess": None})

    def test_judge_missing_input_is_none(self):
        got = play.judge(CLAIM_REFUSED + SUMMARY, 1, ["price", "coins", "extra"], False)
        self.assertEqual(got["values"], {"price": 1, "coins": 0, "extra": None})

    def test_judge_guess_right_and_wrong(self):
        self.assertEqual(play.judge(CLAIM_REFUSED + SUMMARY, 1, INPUTS, True)["guess"], "right")
        self.assertEqual(play.judge(CLAIM_REFUSED + GUESS_REFUSED + SUMMARY, 1, INPUTS, True)["guess"], "wrong")

    def test_judge_guess_on_a_claim_that_holds_is_wrong(self):
        got = play.judge(GUESS_REFUSED + SUMMARY, 1, INPUTS, True)
        self.assertEqual(got, {"claim": "proved", "values": None, "guess": "wrong"})

    def test_judge_rejects_parse_error_and_limits(self):
        parse = "src/Round.antt:3:1: Parse: expected a declaration\n"
        with self.assertRaises(ValueError):
            play.judge(parse, 1, INPUTS, False)
        with self.assertRaises(ValueError):
            play.judge("", 2, INPUTS, False)
        with self.assertRaises(ValueError):
            play.judge(SUMMARY, 3, INPUTS, False)

    def test_judge_rejects_an_error_in_another_declaration(self):
        other = "src/Round.antt:5:1: TypeMismatch: in `ok`: expected type `Bool`\n"
        with self.assertRaises(ValueError):
            play.judge(other + SUMMARY, 1, INPUTS, False)

    def test_judge_rejects_a_claim_refused_without_breaking_values(self):
        gave_up = "src/Round.antt:16:21: NoProofFound: in `claim`: `grind` stopped at its own limit\n"
        with self.assertRaises(ValueError):
            play.judge(gave_up + SUMMARY, 1, INPUTS, False)

    def test_judge_rejects_a_refusal_with_exit_0_or_none_with_exit_1(self):
        with self.assertRaises(ValueError):
            play.judge(CLAIM_REFUSED + SUMMARY, 0, INPUTS, False)
        with self.assertRaises(ValueError):
            play.judge(SUMMARY, 1, INPUTS, False)


if __name__ == "__main__":
    unittest.main()
