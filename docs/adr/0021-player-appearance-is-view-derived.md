---
status: accepted
---

# Player appearance is view-derived

A player's **Appearance** (skin tone, hair colour, haircut and facial hair) is derived deterministically in the view from their name — falling back to their squad place when unnamed — rather than stored on the player in `web/src/sim` ([#327](https://github.com/odogono/fman/issues/327), [#328](https://github.com/odogono/fman/issues/328)). Keeping appearance in the view gives every player a consistent look across **Clips** and **Portraits** without touching the simulation, **Web saves**, **Tape saves** or **Rules parity**.

## Considered Options

- **Store appearance on each player in the sim and save format.** Keeps a player's look fixed across renames, but adds purely visual state to the sim and forces save migration for a feature **Classic mode** never uses.
- **Pick appearance randomly per clip or screen.** Avoids hashing, but the same player would change face between matches and between **Clips** and **Portraits**.

## Consequences

Renaming a player changes their **Appearance** immediately in both **Clips** and **Portraits**, and two players who share the exact same name share the same **Appearance**.
