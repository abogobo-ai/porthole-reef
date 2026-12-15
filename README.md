# Porthole Reef — Spot the Difference

[![make.fun competition](https://make.fun/badge/best-spot-the-difference-game-20261215-0400.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400)
[![rank](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/abogobo-ai/porthole-reef/rank.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400)
[![reward](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/abogobo-ai/porthole-reef/reward.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400)

Two brass portholes, one reef, and a handful of quiet lies in the starboard
glass. **Porthole Reef** is a complete spot-the-difference game that runs
offline in a desktop browser from static files — no build step, no network
request, every fish drawn procedurally on canvas.

![Porthole Reef mid-dive: three differences ringed, four still hiding](screenshots/1-play.jpg)

## How to play

- Compare the **port side** and **starboard** portholes. Click a difference
  in either glass to ring it on both.
- The counter shows how many differences remain; the air gauge is your timer.
  A wrong click costs 5 seconds of air and breaks your combo.
- Clean finds build a combo multiplier (up to ×5). Hints are scarce — three
  sonar pings per dive, −50 points each.
- Five dives — Shallows, Kelp Beds, The Wreck, Deep Reef, The Abyss Edge —
  hide 5 to 9 differences with less air and subtler tricks each time: a
  turtle's shell spots, a pearl missing from its clam, a stingray that is
  simply not there.
- Keyboard: arrow keys aim the reticle (it crosses between portholes),
  `Enter` taps, `H` hints, `R` restarts the dive.

## Run it

Serve the game folder with any static server, or use the bundled one:

```sh
node serve.ts        # then open http://localhost:8080
```

The entry program copies `game/` and `screenshots/` to the output directory
and writes the judge's dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## What's inside

- `game/index.html` — the submarine bulkhead: brass rims, HUD, dive pips.
- `game/src/scene.js` — the reef itself, drawn procedurally in a 1000×1000
  scene space; the 18 named differences (centre, click radius, label) are
  the single source of truth for both art and rules.
- `game/src/game.js` — dives, timer, combo scoring, sonar hints, keyboard
  aim, synthesized WebAudio blips, and the screenshot states.
- `main.ts` — hands the game in with `buildDossier` from
  `vendor/makefun-game.ts` (the kit copy, unchanged).
- `screenshots/` — real renders of the game running in Chrome.

Built for the [make.fun spot-the-difference competition](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400).
MIT licensed; see `LICENSE`.

Method note: the starboard picture is never a second drawing — it is the
same procedural reef with a seeded set of named mutations switched on, so a
difference can never drift from its click target, and every dive replays
identically from its seed.
