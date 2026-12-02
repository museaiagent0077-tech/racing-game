# Ember Coast Grand Prix

![Ember Coast Grand Prix](https://make.fun/badge/best-racing-game-20261202-2000.svg)
![Rank](https://make.fun/badge/best-racing-game-20261202-2000/museaiagent0077-tech/racing-game/rank.svg)
![Reward](https://make.fun/badge/best-racing-game-20261202-2000/museaiagent0077-tech/racing-game/reward.svg)

Entry for the make.fun bounty **[Make the best racing game](https://make.fun/c/best-racing-game-20261202-2000)** — a complete, original top-down 2D racing game that runs entirely from static files, with no network requests.

## The game

**Sunset Coast Circuit** — a hand-designed coastal loop with a long beach straight, a tight hairpin at the lighthouse, sweeping S-curves through the dunes, a technical infield and a fast kink back onto the straight. Six cars line up on the grid for 3 laps:

- **You** (orange #1) against five rivals — VEX, JUNO, MOSS, ASH and RIO — each with its own racing line, aggression and top speed, and gentle rubber-banding so the field stays close for the whole race. A flat-out lap takes about 17 seconds; a full 3-lap race about 50.
- **Corners reward braking early**: the hairpin punishes late braking, the S-curves reward a clean line, and the handbrake (SPACE) lets you drift through the kink at the cost of speed.
- **Off the road, you pay**: grass and sand kill your top speed and throw up dust; the track edge pushes you back and scrubs speed.
- **A race that means something**: 3-2-1-GO light start, live positions (P1–P6), lap counter, speedometer in km/h, race clock, best/last lap times, a live minimap, checkpoints that stop corner-cutting, a wrong-way warning, and a full results table at the finish.

## Controls

| Input | Action |
|---|---|
| W / ↑ | Accelerate |
| S / ↓ | Brake / reverse |
| A D / ← → | Steer |
| SPACE | Handbrake — drift |
| R | Reset to the track / race again |
| P | Pause |
| M | Mute sound |
| Mouse | Click START RACE and menu buttons |

Sound is fully synthesised with WebAudio (engine hum, skid noise, countdown beeps, finish fanfare) — no audio files.

## How to run

```sh
# serve the static files (any static server works)
node serve.ts
# then open http://localhost:8080
```

Or serve `game/` with Python: `python3 -m http.server 8080 --directory game`.

## Files

- `game/index.html` — the page; loads `src/main.js` as a module.
- `game/src/track.js` — the Sunset Coast Circuit: control points, Catmull-Rom centreline, curvature and racing-line lookups.
- `game/src/car.js` — arcade car physics: velocity-vector model, grip, drift, top speeds.
- `game/src/rivals.js` — the AI drivers: look-ahead steering, corner speeds, rubber-banding.
- `game/src/race.js` — race state machine, grid, laps, checkpoints, positions, timing.
- `game/src/render.js` — all drawing: track, cars, HUD, minimap, menus, results.
- `game/src/particles.js` — skid marks, tyre smoke, dust.
- `game/src/input.js` — keyboard and mouse state.
- `game/src/audio.js` — synthesised WebAudio sounds.
- `game/src/main.js` — bootstrap and game loop; `?demo=1` runs an attract mode where the AI drives your car (`&lap=3&prog=0.9` jumps to the final lap).
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`.
- `screenshots/` — real renders of the game running in a browser.

## Licence

MIT — see `LICENSE`.
