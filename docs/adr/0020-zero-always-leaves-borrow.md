---
status: accepted
---

# Zero always leaves Borrow

The original refuses every loan, zero included, once the club owes more than its credit limit (BASIC 2820), and its Borrow prompt has no other way out. A club gets there after a relegation lowers its limit, and under Enhanced rules during a grace period. The original is then stuck for good: no answer ever leaves Borrow or changes the game. So under every ruleset, entering `0` in Borrow now leaves it with the game unchanged, as it does within the limit ([#312](https://github.com/odogono/fman/issues/312)).

This is an exception to the rules parity that ADR-0008 keeps. It changes nothing the original can reach. Every game state the original reaches, it still reaches with the same answers, numbers and random draws. The escape only adds play after a point where the original has none, so the rules, RNG and arithmetic fixtures and the gameplay baseline stay as they are.

## Considered Options

- **Escape under Enhanced rules only.** Original rules would stay faithful, and still trap a player relegated over the limit for the rest of the session and its autosave.
- **Leave Borrow on any refusal.** That moves further from the original than leaving on zero, which the original already does within the limit.

## Consequences

Answers typed after the trap now do something. Under the original, `0` and then a repayment leave the club in Borrow; here the repayment is made. Journals saved before version 17 replay their recorded inputs under the old rule, so a resumed game reaches the same screen, and only new input can leave.
