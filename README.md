# Ember Circuit

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Riodisyaaa/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Riodisyaaa/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

[Ember Circuit on make.fun](https://make.fun/bounty/best-racing-game-20261202-2000)

A complete, original 2D top-down racing game that plays offline in a desktop
browser from static files. Three laps around the Ember Circuit — a loop with
a hairpin, a sweeper, a dent and a carousel — against three AI rivals who stay
in the fight for the whole race. Brake early for the corners: the racing line
rewards it, the grass punishes it.

## How to play

Serve `game/` with any static HTTP server and open `index.html`, or just
open the page: it needs no network and no build step.

- **Drive:** Arrow keys or WASD (Up/W = accelerate, Down/S = brake/reverse,
  Left/Right or A/D = steer). Space also brakes.
- **Pick a car** on the title screen (click, or press 1 / 2 / 3): Comet is
  balanced, Falcon is fastest on the straights but loose in corners, Badger
  grips hard and brakes late.
- **Race:** 3 laps, 4 cars, countdown start. The HUD shows your lap, your
  position, your speed, and your last and best lap times; the minimap shows
  the whole field.
- **Again:** R restarts, P pauses, M mutes the synthesized engine sound.

## What is in the game

- `game/src/track.js` — the circuit: a Catmull-Rom loop, edges, curvature,
  lap progress and off-track tests.
- `game/src/car.js` — arcade car physics, drift and the AI racing-line driver.
- `game/src/race.js` — countdown, lap counting, timing and live positions.
- `game/src/render.js` — track, cars, skid marks, particles, HUD and menus.
- `game/src/input.js` — keyboard and mouse.
- `game/src/audio.js` — engine, tyre and countdown sounds, all synthesized.

Built for the [best racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000) on make.fun.
