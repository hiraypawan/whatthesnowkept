# WHAT THE SNOW KEPT — full Todo / Handoff brief (for the next AI)

Game: RUN Winter Jam 2026 entry. Theme "Snow Surprise". Entry window ends Jan 11, 2027 12:00 PM PT.
Pitch: "The snow kept their footprints. Dig them up before the mountain takes them back."
One map, 45–60 s loop, 3 memories, daily routes. Solo entry by Pawan.
Stack: Vite + React + TypeScript + Three.js (raw Three.js in `src/game/`, no R3F). Windows + Git Bash.

## Where the project lives
- `D:/AgentsAI/What the Snow Kept`
- `gameplan.md` — the full 18-section design + 1st-place playbook. READ IT FIRST (§3 scope guard, §14 bug checklist).
- `VISUAL_PLAN.md` — the art/visual upgrade plan (SDF sculpt pipeline, env, lighting).
- `HANDOFF.md` — short state summary of the last session.
- `src/game/engine.ts` (1519 l) — main loop, states, input, dig, courier, camera, memory, results.
- `src/game/world.ts` (545) — terrain, pines, rocks, cabin, lanterns, sky, particles.
- `src/game/actors.ts` (378) — Nimu, child silhouette, Warden, shard, mound meshes.
- `src/game/audio.ts` (389) — all SFX + wind + memory swell, muted till first tap.
- `src/game/leaderboard.ts` (81) — daily local top-5 board in localStorage + remote adapter hook.
- `src/game/textures.ts` (106) — procedural snow normal map, palettes.
- `src/game/nimuModel.ts` (176) — loads `public/models/nimu_*.obj` with primitive fallback.
- `data/routes.json`, `data/variants.json` — route + 5 daily variant tables.
- `tools/sculpt_nimu.py` — numpy/scikit-image SDF sculpt → marching cubes → OBJ.
- `test/qa.mjs` (20 checks), `test/fps.mjs`, `test/attract.mjs`, `test/playtest.mjs`, `tools/shot.mjs`.

## DONE and verified green (end of last session)
State: full playable loop — TITLE → RUN → MEMORY → ENDING → RESULTS, daily variant,
PB delta, fail/hint/retry, mobile touch, attract loop, audio, daily leaderboard
(local + remote adapter hook).

Verified by actual runs:
- `node test/qa.mjs` → 20/20 PASS (desktop 1280x800 + mobile 390x844 touch)
- `npm run build` → tsc + vite OK (~714 kB js / 194 kB gzip)
- `node test/fps.mjs` → ~106 fps desktop (D3D11)
- `node test/attract.mjs` → attract loop 8/8 lit, tap starts RUN, zero console errors
- Screenshots in `.freepi/screenshots/`: q04-mobile-title, q05-mobile-run, q01-fail-hint, q02-results-first, q03-results-pb

Fixes landed last session (in `engine.ts`):
1. Tap-dig could leave a mound at progress 1 without completing → `onPointerUp` now completes when progress >= 1; tap adds 0.5 (two taps finish a mound).
2. Hazard kill radius was bigger than the visible hole (0.8*scale+0.35) → now `0.78*min(scale,1.6)+0.06` to match the ring.
3. qa.mjs hazard walk point moved to (1.5, -25.4) to sit outside Long Night's larger radius.
4. Daily leaderboard added (`leaderboard.ts`): UTC-day + variant keyed top-5, RESULTS shows "TODAY'S FIVE" with the player's run marked, offline fallback (plan §14).

Remote leaderboard is wired but unused — implement and set before load:
```js
window.__WTSK_LEADERBOARD__ = { submit(day, variantId, time), top(day, variantId) }
```
Local board keeps working as fallback.

## TODO — what is NOT built yet

### A. Visual upgrade pass (VISUAL_PLAN.md — the "make it look real" work)
1. Nimu sculpt pipeline: `tools/sculpt_nimu.py` is written but the OBJ set in `public/models/` needs
   verifying at final quality (SDF ellipsoids + smooth-min capsules, ~40–70k tris, vertex-colour coat,
   fur displacement, separate fur/tail/scarf/scarftail/bag/face meshes). Preview with `preview_3d_model`.
   Target ≤ ~4k tris per game mesh after decimation/bake.
2. Wire models into `actors.ts` (async load, primitive fallback already present) — confirm no pop/hitch on load.
3. Environment pass in `world.ts` + `textures.ts`:
   - terrain 200×260 grid, real fBm value noise + ridged valley walls, vertex-coloured snow
   - tiling procedural snow normal map so the surface catches the moon
   - pines: 5-tier layered cones, snow-loaded (white top tier, dark green lower), instanced, varied scale/rotation
   - rocks: displaced icosahedrons + snow caps by upward normal
   - cabin: plank walls, snow-laden roof, glowing window (emissive + point light), chimney smoke
   - lanterns: metal post, glass cage, flickering warm light + halo sprite
   - sky: gradient dome (indigo horizon → near black zenith) + star field + moon disc, matching FogExp2 colour
   - particles: two snow layers (near big flakes w/ motion, far fine dust), wind-driven
4. Lighting/post: 2048 shadow map moon directional + hemisphere fill + warm point lights at lanterns/window,
   ACES tone mapping exposure ~1.05, additive glow sprites (NO EffectComposer — bundle size + fps), CSS vignette/grain toned down.
5. Verify: `npm run build`, `node test/qa.mjs` (20/20), `node test/fps.mjs` (>60), before/after screenshots;
   the t=8s frame must be postcard-quality (plan §4, §8).
6. Plan §18 fallback: if sculpt is off track, ship stylised low-poly + procedural normals + vertex AO,
   NEVER cut lighting/fog/palette.

### B. Gameplay / content polish still open from gameplan.md
- §5 Memory M1–M3 cutscenes ≤6 s, child amber silhouettes, exact subtitle lines, letterbox, desaturation, skippable after first view.
- §5/§7 Ending: footprint constellation pull-back + Warden warm eye, hold 1.5 s, card "The Mountain Remembers."
- §7 Juice audit: squash/stretch on Nimu, poof particles (pooled), domino footprint ignition, Warden shadow sweep
  at split (2 s + sub-bass thump), shard float + 60 ms hit-stop, fail micro-shake + snow burst + hint shot,
  pine sway, wind gusts, `navigator.vibrate(20)` try/catch, zero dead taps.
- §11 Audio audit: all CC0; mix check — memory swell louder than wind, no clipping, every action has a sound.
- §9 Budgets: 60 fps desktop / ≥50 fps mid Android, draw calls < 100, tris < 150k, GLB < 20 MB,
  particles ≤ 400, zero allocations in update loop, dt clamp 50 ms, WebGL context-loss handling.
- §14 Bug checklist re-run (multi-touch, retry spam during fail anim, dispose on retry, decal z-fighting,
  UTC-midnight seed flip mid-run, attract restart on visibility change, ending hold interrupted by resize).
- §12 agent-qa: 30-min soak, 2 real phones, §17.5 WOW gate (8/10 find first memory unprompted;
  surprise must be named as silhouette/footprint ignition or Warden shadow; 6/10 tell-a-friend; 7/10 play again).

### C. Human-only / blocked on Pawan (never automate)
- Install rundot CLI, `rundot login`, then `rundot deploy --public` (CLI not installed on this machine yet; needs his credentials).
- Enter the jam via Creator Hub (human only — deploying is NOT entering).
- 2-phone testing, 30-min soak, playtester WOW gate.
- Ask on RUN Discord about India payout eligibility (Tipalti) — open risk from plan §2.
- Growth: 15 s vertical reveal clip every 3–4 days; public Day 1–2 for the earliest-publication tiebreaker.

## Commands
```
npm run build          # tsc + vite build
node test/qa.mjs       # 20-check gate
node test/fps.mjs      # fps measurement
node test/attract.mjs  # attract loop / tap-to-start
node test/playtest.mjs # scripted playthrough
node tools/shot.mjs    # screenshots
```

## Rule for the next AI
Scope guard (§3): if it does not make the 60 seconds more astonishing or bring the player back tomorrow,
do not build it. No new dependencies without appending to §13. Commit after every passed AC.
