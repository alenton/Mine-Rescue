# Mine Rescue (`Sector G0144`)

Tactical subterranean search-and-extraction game built with HTML5 Canvas, zero-dependency Vanilla ES6+ JavaScript, and a procedural Web Audio API sound engine across **12 escalating sectors**.

Guide your rescue rig (`30x20` grid @ `32px` tiles, `960x640` logical resolution) through collapsing mine shafts, use your directional headlamp and acoustic sonar to locate trapped miners, avoid triggering unstable ceilings and crushing bulkheads, and extract all survivors before oxygen expires or structural integrity fails.

---

## How to Run

### Option 1: Open Directly (`file://`)
Double-click **`index.html`** in your file explorer or open it directly in Chrome, Edge, or Firefox.
- When loaded via `file://`, `index.html` automatically loads the offline classic-script bundle (`js/offline-bundle.js`) so browsers do not block ES module imports via `file://` CORS restrictions.

### Option 2: Local HTTP Server (Recommended for Development)
Serve the project root over HTTP to run native ES6+ modules directly from `js/main.js`:

```powershell
# Using Node / npx
npx serve .
```

Or open the folder with **VS Code Live Server**, then navigate to `http://127.0.0.1:<port>/index.html`.

> **Note:** If you modify source files under `js/engine/`, `js/config/`, `js/render/`, `js/audio/`, or `js/main.js`, re-serve over HTTP for immediate module changes or regenerate `js/offline-bundle.js` for `file://` launches.

---

## Controls

| Action | Input |
|---|---|
| Move | `W` `A` `S` `D` or `Arrow Keys` |
| Aim Headlamp | `Mouse Cursor` (falls back to movement direction) |
| Emit Sonar Ping | `Space` |
| Rescue Worker / Brace Pillar | `E` (hold/press near miner or structural pillar; proximity escort pickup is also active) |
| Start / Advance Screen | `Enter` or `Left Click` |
| Title Quick-Select Sector (`01–12`) | `1`–`9`, `0` (`10`), `-` (`11`), `=` (`12`), `Left`/`Right` Arrows, or click sector pill |
| Instant Retry Current Sector | `R` |
| Pause / Resume | `P` |
| Toggle Audio Mute | `M` |
| Return to Title Screen | `Esc` |

---

## Core Mechanics

- **Sub-Pixel Movement & Escort Physics:** Fixed `60 Hz` deterministic simulation loop with circle-tile sliding (`192 px/s` rescuer max speed, corner sliding at `172 px/s`) and breadcrumb-following trapped workers (`206 px/s`, `0.95x` when panicked, automatic distance catchup beyond `32 px`).
- **Headlamp & Darkness Occlusion:** Ray-traced visibility cone with ambient safety aura and dynamic lighting profiles per sector (down to near-total darkness `0.985` alpha in *Blind Shaft*).
- **Acoustic Sonar (`Space`):** Expanding wave (`520 px/s`, up to `720 px` radius, `3.8s` reveal) echoes off cavern walls, reveals trapped miners, and color-codes unstable ceilings (`amber` `>= 0.35`, `red` `>= 0.72`). On high-acoustics sectors (`S-04`, `S-11`, `S-12`), rapid cooldown-spamming spikes `sonarFatigue` (`> 1.35`) and triggers ceiling collapses.
- **Unstable Ceilings, Falling Boulders & Pillars:** Standing or sprinting beneath fractured seams adds proximity stress (`0.5` telegraph crackle/glow; `1.0` collapse), spawning falling cave-in boulders, dealing structural integrity damage (`8–14` depending on sector), and triggering neighbor cascades where configured. Bracing nearby pillars (`E` within `48 px`) helps stabilize adjacent structural supports.
- **Dynamic Stage Hazards:**
  - **Hydraulic Bulkheads & Twin Pistons:** Alternating or interval-timed doors and `wallSwap` corridors with visual/audio telegraph countdowns (`1.15s–1.8s` warnings). Entering late crushes the player or trailing workers.
  - **Tectonic `on_rescue` Shifts:** Rescuing trapped miners collapses entry routes and opens secondary unstable loops or shatters weak walls.
  - **Global Seismic Tremors:** Periodic cavern-wide shockwaves (`S-07` every `12s`, `S-12` every `10s`) that spike stress on every unstable tile simultaneously.
  - **Split Extraction Lifts:** Alternating active extraction shafts (`S-08` rotates between North Lift and South Lift every `8.5s`).
- **O2 / Stabilizer Canisters:** Field pickups (`CANISTER_KINDS.OXYGEN_STABILIZER`) grant bonus countdown time (`+10s`), restore structural integrity (`+10%`), and relieve nearby ceiling stress (`-0.30` to `-0.35`).
- **Procedural Web Audio Synth (`M`):** Zero-asset synthesized subterranean ambient drone, metallic sonar ping sweep, rock crackle, heavy cave-in rumble, bulkhead shift chimes, worker distress beacons, rescue confirmation chimes, and final-10-seconds alarm ticks.
- **Integrated HUD & Diegetic Feedback:** Top/bottom bars render sector index/code (`01/12–12/12`), worker rescue icons, countdown timer (pulsing red under `15s`), sonar charge gauge, structural integrity bar, world-space stabilization rings, and `2.0s` sector briefing banners.

---

## 12-Sector Campaign Overview

| # | Code | Sector Name | Tier | Timer | Workers | O2 Canisters | Primary Mechanics |
|---|---|---|---|---:|---:|---:|---|
| 01 | `S-01` | Upper Drift | `ONBOARDING` | `90s` | `2` | `0` | Static geometry, clear sightlines, 3 telegraphed unstable seams |
| 02 | `S-02` | Faultline Gate | `ELEVATED` | `65s` | `2` | `1` | Timed bulkheads + post-rescue tectonic shift sealing entry path |
| 03 | `S-03` | Crumbly Seam | `HAZARDOUS` | `75s` | `2` | `1` | Chain-reaction unstable seams (`0.54` cascade) + braceable pillars |
| 04 | `S-04` | Blind Shaft | `HIGH RISK` | `80s` | `2` | `1` | Extreme darkness (`0.985` alpha) + high acoustic sonar sensitivity (`1.85x`) |
| 05 | `S-05` | Twin Pistons | `EXTREME` | `70s` | `2` | `1` | Four alternating `wallSwap` piston corridors (`5.2s` interval) |
| 06 | `S-06` | Deep Pocket | `HIGH RISK` | `85s` | `3` | `1` | Multi-stage `on_rescue` portal shifts after every rescued miner |
| 07 | `S-07` | Tremor Clock | `HARD` | `75s` | `3` | `2` | Global seismic tremor pulses every `12s` (`+0.28` stress spike) |
| 08 | `S-08` | Split Extraction | `HARD` | `80s` | `3` | `1` | Extraction lift rotates between North/South shafts every `8.5s` |
| 09 | `S-09` | Labyrinth Collapse | `HARD` | `72s` | `3` | `3` | Dense unstable maze requiring canister routing for air & stabilization |
| 10 | `S-10` | Redline Descent | `REDLINE` | `55s` | `4` | `2` | Four rapid `3.8s` gates, `16s` tectonic shift, strict `55s` oxygen clock |
| 11 | `S-11` | Core Fracture | `ENDGAME` | `75s` | `4` | `2` | Simultaneous pistons, chain collapse (`0.48`), high sonar stress (`1.88x`) |
| 12 | `S-12` | Omega Cave-In | `OMEGA` | `70s` | `5` | `2` | `5` miners, `5` rescue portal shifts, `10s` tremors (`+0.22`), `4.5s` gates, chain fractures |

---

## Architecture & Module Map

```text
MineRescue(G0114)/
├── index.html               # Game host shell, responsive bezel, HTTP/file:// boot loader
├── style.css                # 960x640 aspect-locked viewport & responsive cabinet styles
├── README.md                # Project documentation
└── js/
    ├── main.js              # createGameRuntime, FixedTimestepLoop (60 Hz), InputController, HiDPI scaling
    ├── offline-bundle.js    # Classic-script bundle enabling offline file:// launches
    ├── audio/
    │   └── synth.js         # MineAudioSynth — Web Audio procedural sound engine
    ├── config/
    │   └── levels.js        # LEVELS (S-01..S-12), validateLevelConfig, validateAllLevels, STARTUP_LEVEL_VALIDATION
    ├── engine/
    │   ├── collision.js     # AABB/circle sweep, corner sliding, LOS, sonar rays, crush/overlap helpers
    │   ├── hazards.js       # HazardManager — stress accumulation, chain collapses, boulders, bulkheads, tremors
    │   ├── oxygen.js        # OxygenPressureSystem & EmergencyCanister — countdown & stabilizer canisters
    │   ├── player.js        # PlayerRescuer — kinematic velocity & aim controller
    │   ├── sonar.js         # SonarSystem — ping cooldown, radial reveal, severity classification
    │   ├── state.js         # GameStateMachine — transitions, briefing timer, HUD & breakdown state
    │   ├── tilemap.js       # TileMap (30x20 @ 32px), TILE_TYPES, gate & pillar state helpers
    │   └── workers.js       # WorkerManager & WorkerEntity — panic, distress beacons, trail following, extraction
    └── render/
        └── renderer.js      # GameRenderer — layered world, darkness mask, sonar waves, HUD, title & overlays
```

### Core Tuning Constants

- **Player Kinematics (`js/engine/player.js`, `js/engine/collision.js`):**
  - `PLAYER_RADIUS = 10` px
  - `PLAYER_MAX_SPEED = 192` px/s (`6.0` tiles/s)
  - `PLAYER_ACCEL = 1850` px/s², `PLAYER_FRICTION = 2050` px/s², `PLAYER_TURN_BOOST = 1.4`
  - `CORNER_SLIDE_MARGIN = 11` px, `CORNER_SLIDE_SPEED = 172` px/s
- **Escort Workers (`js/engine/workers.js`):**
  - `WORKER_FOLLOW_SPEED = 206` px/s (`0.95x` when panicked, catchup boost up to `1.16x` beyond `32` px gap)
  - `WORKER_INTERACT_RADIUS = 38` px, `WORKER_AUTO_PICKUP_RADIUS = 22` px
- **Hazards & Sonar (`js/engine/hazards.js`, `js/engine/sonar.js`):**
  - `STRESS_TELEGRAPH_THRESHOLD = 0.5`, `STRESS_COLLAPSE_THRESHOLD = 1.0`, `STRESS_PROXIMITY_RADIUS = 46` px
  - `SONAR_DEFAULT_COOLDOWN = 2.2` s (`2.3–2.4` s on high-sensitivity sectors), `SONAR_WAVE_MAX_RADIUS = 720` px, `SONAR_WAVE_SPEED = 520` px/s

---

## Startup Validation

At module initialization, `js/config/levels.js` automatically runs `validateAllLevels(LEVELS)` (`STARTUP_LEVEL_VALIDATION`) to assert that every level `1–12`:
- Has exact `30x20` tile dimensions, valid player spawn, and non-empty extraction cells
- Matches expected worker counts (`2–5`) on traversable cells
- Preserves BFS path reachability across spawn, workers, canisters, and extraction targets (including post-shift states)
