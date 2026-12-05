# Changelog

All notable changes to this project are documented in this file.

## [1.2] - 2026-12-05

### Added
- **App Version Indicator**: Displayed `v1.2` in the header bar and footer (`src/App.vue`, `package.json`).
- **Auto ERS Toggle**: Added an `AUTO ERS` control next to `HARVEST`, `BALANCED`, and `OVERTAKE` on each player pitwall card; clicking `AUTO ERS` (or re-clicking the active manual mode) resumes automatic ERS switching (`src/App.vue`, `src/composables/useF1Sim.js`).
- **True 3D Perspective Circuits & Smooth Transitions**: Added curvature-adaptive centerline smoothing, non-fold ribbon clamping, per-circuit elevation interpolation, and a black 3D grid backdrop (`src/data/circuit3d.js`, `src/data/regionalBackdrops.js`), replacing the previous background image.
- **24-Circuit Tire Degradation Profiles**: Configured Soft / Medium / Hard per-lap wear rates and expected stint life across the calendar circuits (`src/data/circuitPhysics.js`, `src/composables/useF1Sim.js`).
- **Rigid-Body Physics & Telemetry**: Integrated `cannon-es` rigid-body step simulation (`stepF1CannonRaceWorld`), aero drag/downforce trim, thermal windows, fuel burn, and 8-speed gear/RPM curves (`src/physics/f1PhysicsEngine.js`).
- **Overtaking, DRS & Flag Rules Engine**:
  - Added Pace + Aggression vs Pace + Defense duels, similar-pace counter-overtake switchbacks, and dual high-aggression crash/DNF risk.
  - Enforced DRS rules: available to all drivers in Practice and Qualifying, blocked for the P1 race leader (with rare tactical switchback exception), and disabled under Yellow/Red flags.
  - Enforced strict no-overtaking under Yellow Flag, Safety Car, and Red Flag periods.
  - Expanded Live Commentary feed for overtakes, defense holds, switchbacks, flags, pit stops, and DNFs (`src/data/commentary.js`).

### Fixed
- **Stint Pace Degradation & Pit Reset**: Wired dynamic tire degradation (`dynDegradation.tireMult`) directly into target cornering/straight speeds so pace drops progressively with tire wear and resets back to fresh pace on pit exit (`src/composables/useF1Sim.js`).
- **Pack Gap Containment**: Enforced full-race gap limits across all active cars (`P2` through `P22`) so mid-pack and frontrunners avoid 140s+ runaway gaps.
- **Overtaking Flow & Safety Car Chains**: Prevented Turn 1 / Safety Car restart collision loops with a restart collision grace window and Safety Car cooldown, lowered contact restitution, strengthened DRS/slipstream propulsion, and prevented same-frame overtake ping-pong (`src/composables/useF1Sim.js`, `src/physics/f1PhysicsEngine.js`).
- **Car Camera Cycling**: Simplified car angle inspection to click-to-cycle directly on the bottom-left image controls and removed audio playback dependencies (`src/App.vue`, `src/data/commentary.js`).

## [1.0] - 2026-12-04

### Added
- Initial 2027 Formula 1 World Championship simulator with 24-round calendar, 11 teams, 22 drivers, editable ratings, tire selection, and live race simulation.
