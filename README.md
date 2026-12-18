# Dragon Rider: Skies of the Hunter War

A 3D third-person dragon flight game built with Three.js. Fight, race and train dragons across a 20 km procedurally generated archipelago. Start on a Night Striker and level up until the Mother of All Dragons answers your call.

## Run

```
npm install
npm run dev
```

Then open http://localhost:5199 (or the port Vite prints). Click **Begin Adventure** to capture the mouse.

## Controls

| Key | Action |
| --- | --- |
| Mouse | Steer / aim |
| Left click | Breath attack |
| W / S | Speed up / slow down |
| Shift | Boost (uses stamina) |
| Space | Climb, take off, break free of nets |
| C / Ctrl | Dive |
| A / D | Barrel-roll dodge |
| R | Dragon special ability |
| E | Start race, arena training, hold to tame wild dragons |
| F | Dock on a Dragon Carrier or Havenhold stable / launch |
| 1-6 (docked) | Switch dragon |
| T | Turret placement mode (100 gold, click to build) |
| M | World map |
| Backspace | Quit race / training |

### Touch (phones and tablets)

Touch controls switch on automatically on touch-screen devices; add `?touch` to the URL to force them on a desktop (`?touch=0` forces them off). Landscape works best.

- **Left half:** a floating stick that steers in the air and walks on the ground.
- **Right half:** drag to look and aim. You can also drag the **FIRE** button while holding it.
- **Thumb cluster:** FIRE, UP (take off, break nets), DIVE, BOOST, ROLL, SPECIAL, and ACTION (appears when there's something to race, train or tame).
- **Top bar:** MAP, TURRET, DOCK/LAUNCH, QUIT (only during races and training), and pause.
- **Docked:** tap a dragon in the stable to ride it.

## Dragons

| Level | Dragon | Breath | Special |
| --- | --- | --- | --- |
| 1 | Night Striker | Plasma Blast (explodes on impact) | Shadow Cloak |
| 3 | Ember Wing | Flame Stream (sets ships burning) | Inferno Ring |
| 5 | Venom Lash | Acid Spit (corrodes hulls) | Acid Rain |
| 7 | Thunder Drum | Sonic Shockwave | Sonic Boom |
| 10 | Storm Crest | Chain Lightning | Thunderstorm |
| 15 | Mother of All Dragons | Glacier Breath (freezes fleets) | Alpha Command (all nearby dragons join you) |

Progress, your turrets, and the explored map are saved in the browser's localStorage.

## Code layout

- `src/world.js` — terrain heightfield, streamed chunks, ocean, sky, settlements
- `src/map.js` — fog-of-war map and minimap
- `src/player.js` — flight model, landing, docking, camera
- `src/weapons.js` — breath weapons, projectiles, explosions, specials
- `src/ships.js` — hunter fleets and dragon carriers
- `src/ai.js` — wingmen, escorts, hunter riders, wild dragons
- `src/turrets.js`, `src/activities.js` — turrets, races, training, taming
- `src/models.js` — procedural low-poly models
