# Lantern Drift Grand Prix 🏮🏎️

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Hardybooom/lantern-drift-grand-prix/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Hardybooom/lantern-drift-grand-prix/reward.svg)

An original top-down **kart racer** set at a night-market festival. Eight karts
line up on the starting grid and race **3 laps** around a lantern-lit circuit
past market stalls and trees. Pick up **item lanterns**, grab gold coins,
drift through corners for a boost, and cross the finish line first.

## How to play

Open `game/index.html` in a desktop browser (static files, works offline), or:

```sh
node serve.ts   # then open http://localhost:8080
```

- **Drive:** arrow keys or WASD
- **Use item:** SPACE
- **Drift:** hold SHIFT while steering — release for a boost
- **Mouse:** click to start; hold the button and your kart steers toward the pointer

## What's in the race

- **Track** — a closed spline circuit with red/white borders, a checkered
  start/finish band, lantern strings overhead, market stalls and trees
- **8 karts on a grid** — you plus 7 AI rivals (Sinta, Bimo, Rara, Dimas,
  Putri, Galih, Nadia) with individual skill, racing lines and item use
- **Items you pick up** — 🌶 Cabai Turbo (boost), ☂ Payung Shield (blocks one
  hit), 🛢 Minyak Licin (oil slick that spins rivals out)
- **Gold coins** — each one adds a little top speed
- **Lap counter, live position, standings, circuit minimap, speedometer**
- **Finish podium** with final standings and your race time; press R to race again
- **Synth sound effects** (WebAudio, no audio files), off-road slowdown,
  kart-vs-kart bumps, drift smoke and boost flames

## Entry program

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` and writes `dossier.json` using `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots in `screenshots/` are real renders of the game
(`?shot=grid|race|item|finish` staging modes in `game/game.js`).

## License

MIT — see `LICENSE`. All art, names and sounds are original and procedural.
