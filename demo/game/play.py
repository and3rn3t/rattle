"""How a round of Proof or Bust is put to AnTT, and how its answer is read.

A round is an AnTT file that defines a test `ok` of the round's claim on given inputs, and
`claim : (inputs) → ok inputs ≡ true`, proved by `grind`. AnTT accepts `claim` when the claim
holds for every input, and refuses it with values that break it when it doesn't. A player's
guess is one more declaration, `guess : ok 6 5 ≡ false`, proved by `refl`: AnTT computes
`ok 6 5`, so it accepts the guess exactly when those values break the claim.

check.sh uses this to test the rounds, and the website's checker (demo/site/container) uses it
to referee the game.
"""

import json
import os
import re

# The start of a message: file, line, column, kind, and for most kinds the declaration.
MESSAGE = re.compile(r"^\S+:\d+:\d+: (\w+):(?: in `([^`]+)`:)?")
BREAKS = "the goal does not follow"


def compose(source: str, guess: list[int] | None) -> str:
    """The text to check: the round, and the guess as a declaration if there is one."""
    if guess is None:
        return source
    numbers = " ".join(str(n) for n in guess)
    return f"{source}\nguess : ok {numbers} ≡ false\nguess = refl\n"


def judge(output: str, exit_code: int, inputs: list[str], has_guess: bool) -> dict:
    """Reads AnTT's output for a composed round.

    Returns {"claim": "proved" | "broken", "values": {input: number or None} or None,
    "guess": "right" | "wrong" | None}. `values` are the breaking values that AnTT printed;
    an input it did not print is None. Raises ValueError for anything but a clean accept or
    refusals of `claim` and `guess` alone, since then AnTT has not refereed the round.
    """
    refused = {}  # declaration -> its whole message
    name = None
    for line in output.splitlines():
        m = MESSAGE.match(line)
        if m and m.group(1) == "warning":
            name = None
        elif m:
            name = m.group(2)
            if name not in ("claim", "guess") or name in refused:
                raise ValueError(f"AnTT did not referee this round: {line}")
            refused[name] = line
        elif name and line.startswith(" "):
            refused[name] += "\n" + line
    if exit_code != (1 if refused else 0):
        raise ValueError(f"AnTT ended with status {exit_code} and {len(refused)} refusal(s)")
    if "guess" in refused and not has_guess:
        raise ValueError("AnTT refused a guess that was not made")

    values = None
    if "claim" in refused:
        if BREAKS not in refused["claim"]:
            raise ValueError(f"AnTT refused the claim without values that break it: {refused['claim']}")
        values = {}
        for i in inputs:
            m = re.search(rf"`{re.escape(i)}` = `(\d+)`", refused["claim"])
            values[i] = int(m.group(1)) if m else None
    return {
        "claim": "broken" if "claim" in refused else "proved",
        "values": values,
        "guess": ("wrong" if "guess" in refused else "right") if has_guess else None,
    }


def load_rounds(folder: str) -> dict[str, dict]:
    """rounds.json by id, in playing order, each with the `source` of its AnTT file."""
    with open(os.path.join(folder, "rounds.json"), encoding="utf-8") as f:
        rounds = json.load(f)
    for r in rounds:
        with open(os.path.join(folder, "rounds", f"{r['id']}.antt"), encoding="utf-8") as f:
            r["source"] = f.read()
    return {r["id"]: r for r in rounds}
