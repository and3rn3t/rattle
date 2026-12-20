# Proof or Bust

Ten rules from a video game, and a claim about each one. Decide whether the claim is **always true**, or find the numbers that **break it**. A real proof checker is the referee.

{{game}}

## How the referee works

The referee is [AnTT](GLOSSARY.md), the proof checker behind Rattle. Each round is a small file of real AnTT code, and your bet is checked the moment you make it:

<div class="panels">
<figure>
<svg viewBox="0 0 240 92" aria-hidden="true">
<text x="14" y="14">a test</text>
<path class="axis" d="M14 32H226"/>
<circle class="dot" cx="30" cy="32" r="5.5"/><circle class="dot" cx="78" cy="32" r="5.5"/><circle class="dot" cx="126" cy="32" r="5.5"/><circle class="dot" cx="210" cy="32" r="5.5"/>
<g class="bug" transform="translate(168 32)"><path d="M-5-4-10-8M-6 0h-5M-5 4-10 8M5-4 10-8M6 0h5M5 4 10 8"/><ellipse rx="5.5" ry="7"/></g>
<text x="14" y="62">a proof</text>
<path class="all" d="M18 78H222"/>
</svg>
<figcaption>When a claim is <strong>always true</strong>, AnTT proves it for every possible input at once. A test can only try some numbers; a proof covers all of them.</figcaption>
</figure>
<figure>
<svg viewBox="0 0 240 92" aria-hidden="true">
<path class="axis" d="M14 46H226"/>
<path class="all" d="M18 46H150"/>
<g class="bug" transform="translate(160 46)"><path d="M-5-4-10-8M-6 0h-5M-5 4-10 8M5-4 10-8M6 0h5M5 4 10 8"/><ellipse rx="5.5" ry="7"/></g>
<text x="160" y="76" text-anchor="middle">AnTT's numbers</text>
</svg>
<figcaption>When a claim <strong>breaks</strong>, AnTT refuses to prove it, and prints numbers that break it. Those are the numbers you see after a round.</figcaption>
</figure>
<figure>
<svg viewBox="0 0 240 92" aria-hidden="true">
<path class="axis" d="M14 46H226"/>
<circle class="dot" cx="96" cy="46" r="7"/>
<text x="96" y="76" text-anchor="middle">your numbers</text>
</svg>
<figcaption>When you type numbers, AnTT works out the rule with exactly those numbers, to see whether they break the claim.</figcaption>
</figure>
</div>

Nothing about a round's answer is in this page. It comes from the checker after you bet, and each result has a "Show the real AnTT" link with the round's file. If you want to write proofs like these yourself, try the [playground](/playground).
