# WHAT THE SNOW KEPT — plan.md (v4, winning edition)
RUN Winter Jam · Theme: Snow Surprise
Entry window: Dec 17, 2026 12:00 PM PT → Jan 11, 2027 12:00 PM PT (= Dec 18, 1:30 AM → Jan 12, 1:30 AM IST)
Prizes: $20,000 pool across 11 winners — 1st $10,000 · 2nd $3,000 · 3rd $2,000 · 4th $1,000 · 5th $850 · 6th $700 · 7th $600 · 8th $500 · 9th $450 · 10th $400 · Community Choice $500. Max possible $10,500.
Judging (Editor's Choice): 40% player metrics (size + retention of player base) · 40% editor judgment (fun, polish, originality, hook, hit potential) · 20% creative use of theme. Community voting Jan 11–15 (1 vote per entry per user per UTC day, max 5 days).
Internal targets: loop playable Day 1 · PUBLIC by Day 2 morning · entered by Day 3. Latest safe start: Jan 4.

## 0. HOW TO USE (OpenCode + DeepSeek v4.1)
You are the entire dev team for this game. Execute §12 subagents in order, ONE at a time.
A task is done ONLY when its acceptance test (AC) passes on desktop AND a phone browser.
Commit after every passed AC. No features outside the scope guard (§3). No new dependencies without a note in §13.
When you need data (route layouts, hazard tables, variant configs), design it yourself per the specs and store it in /data as JSON.
Priority rule for every decision: if it does not make the 60 seconds more astonishing or bring the player back tomorrow, it does not get built.
Read §17 (1st-place playbook) before starting any subagent.

## 1. MISSION
Pitch: "The snow kept their footprints. Dig them up before the mountain takes them back."
One map. One 45–60 second loop. Three memories. Daily routes. NOTHING ELSE.
The promise to the player: 60 seconds of quiet, then one thing happens that you did not expect and cannot stop thinking about.

## 2. JAM COMPLIANCE (rule → how we comply)
- Build with rundot CLI → repo starts with: `rundot login` then `rundot init --template 3d-react what-the-snow-kept`. Develop IN this repo.
- New game built during the Entry Period → repo is created inside the window.
- Publish publicly + "Enter the jam" form → `npm run build` → `rundot deploy --public` → after approval a HUMAN enters via Creator Hub. Deploying is NOT entering. Never automate entry.
- Original work, no 1:1 clones, no copyrighted characters/names/art → all assets original or CC0.
- No bots, vote trading, incentivized voting → only real promotion. (Incentivized voting = instant disqualification.)
- All team members credited → solo entry; in-game credit: "Made by Pawan".
- Tiebreaker = earliest publication time → publish public as early as the loop is playable; do not wait for polish. Updates never reset entry.
- Winners respond within 7 days + signed declaration → Pawan checks email daily from Jan 15 (spam folder too).
- No purchase necessary → do NOT use RUN's paid image/audio/video generation.
Open risk: India payout eligibility unconfirmed (rules say countries where RUN's processor Tipalti can legally pay) → Pawan asks on RUN Discord in week 1.

## 3. SCOPE GUARD
BUILD: 1 map, dig mechanic, courier run, 1 route split, 3 memory cutscenes, daily variants, personal best, RUN daily leaderboard, instant retry, title + results screens, attract loop, Warden shadow spectacle, footprint-constellation ending, share line.
CUT (do NOT build): multiplayer, camera control, settings menu, text tutorials, streaks, cloud saves, localization, graphics options, achievements, PB history UI, separate profile screens.
REUSE (not cut, not unique): 1 lantern post + 1 pine with variation (do not sculpt 3 each).
If a task does not make the 60 seconds more astonishing or bring the player back tomorrow, it does not get built.

## 4. FIRST 60 SECONDS (rewritten — this is the audition)
- 0–5s: title shows the name + one pulsing amber drift within 1s of load. Idle 4s → attract loop (drift glows, one footprint ignites, loops). Tap anywhere to start, no tutorial text.
- 5–15s: first dig. The snow ANSWERS: a child silhouette bursts out of the drift, runs the hidden path ahead of Nimu, and amber footprints ignite in sequence down the valley, then fade. Zero text. This teaches the mechanic and delivers the surprise.
- 15–30s: guide Nimu along the ignited prints; first crossing is safe (teach by doing). Tap → visible response < 100ms.
- 30–45s: split: lantern trail (safe, slower) vs shortcut (crevasse risk, memory shard). As the player reaches the split, the Warden's enormous shadow sweeps the valley; for 2s every hidden footprint flashes amber-teal. Pure spectacle, no input.
- 45–60s: reach the cabin → Memory 1 plays (≤6s) → ending beat: camera pulls back, thousands of amber footprints light through the snow like constellations, the Warden's warm eye in the middle (hold 1.5s) → card "The Mountain Remembers." → results: time, PB delta, memory icon, child's quote, big RETRY, 5-word share line "The snow kept their footprints."
- First screenshot at t=8s must be postcard-quality: blue night, amber trail, Nimu silhouette, glowing drift. If it is not, lighting/palette is wrong.

## 5. STORY, DIALOGUE, SCREENS
- NIMU: the little courier you steer. Never speaks.
- THE CHILD: amber silhouette in memories. Voice only (text subtitle + soft chime on its line; no recorded voice needed).
- THE WARDEN: enormous creature; only prints and shadow until the final shot; the eye is warm, not scary.
- M1: "This way, big friend. Almost home."
- M2: "The storm took the lanterns. It did not take us."
- M3: "The mountain never forgot us. Tonight we remember it back."
- ENDING: the valley lights up with the footprint constellation; the Warden's eye opens, warm. Card: "The Mountain Remembers."
- TITLE SCREEN: game name + one glowing pulsing drift, tap anywhere to start, no tutorial text; attract loop after 4s idle.
- RESULTS: time, PB delta, memory icon, one line of the child's quote, big RETRY button, share line.
- FAILURE: crevasse fall → 0.4s tumble + vignette + 1s snow-cave shot with one glowing footprint pointing the right way (free hint) + one-tap retry.
Story rules: story never blocks play; failing never removes a found memory; main story ends in one sitting; daily routes unlock after M1 and become the default surface after first clear.

## 6. MECHANICS (feel spec)
Input, ONE rule: pointer down ON a mound → DIG (raycast, shrink while dragging). Pointer down anywhere else → MOVE (set target, courier follows). 8px drag threshold before the mode locks; modes never flip mid-gesture.
Movement: target lerp 0.15s, turn rate 240°/s, speed 4.5 u/s. Revealed path + lantern trail = 100%; unrevealed deep snow = 40%. Tap → visible response < 100ms.
Dig: mound scale eases down 0.4s per swipe pass; at ≤30% an amber footprint decal fades in (0.2s) + poof particles + crunch sound + 3-note chime. First drift pulses until first dig, then triggers the silhouette run.
Fail: crevasse fall → 0.4s tumble + vignette + snow-cave hint shot + one-tap retry in < 1s; hazards reshuffle; memories kept.
Camera: fixed 3/4 angle, soft follow (lerp 0.08, small deadzone). No user control. Ending pull-back is a scripted camera move only.
Daily: variant = UTC dayIndex % 5 → Lanterns Out / Shortcut Blocked / Split Prints / Whiteout / Long Night. Same map, different hazard table (/data). Title shows "Today's Route" + variant name + 1-tap start.
Personal best per route+variant in localStorage; RUN daily leaderboard as the primary replay driver; show delta vs PB.

## 7. GAME FEEL & JUICE (non-negotiable)
Squash/stretch on Nimu (turn lean, start squish) · poof particles on dig (pooled) · footprints ignite in reveal order like dominoes (staggered glow-pulse) · Warden shadow sweep at the split (2s, sub-bass thump) · shard floats + glows + 60ms hit-stop on pickup · memory: letterbox bars, world desaturates, amber silhouette replay, cello/piano drone swell clearly louder than wind · ending: footprint constellation reveal, hold 1.5s · fail: 0.2s camera micro-shake + snow burst + hint shot · pines sway, wind gusts modulate snowfall, lantern flicker · optional navigator.vibrate(20) on dig/fail (Android, try/catch) · zero dead taps anywhere.

## 8. GRAPHICS (high-fidelity look, fast engine)
Renderer: ACESFilmicToneMapping, sRGB, antialias, pixelRatio = min(devicePixelRatio, 2), PCFSoft shadows.
Materials: every hero asset gets a normal map baked in Blender from a high-poly sculpt where time allows; if §19 fallback triggers, procedural normals + vertex AO. Snow: tuned standard material with sparkle glints (noise-driven emissive/roughness), subtle blue bounce. Amber emissive 1.5, glow faked with additive glow sprites (NO postprocessing stack; vignette = CSS overlay).
Lights: 1 cool directional "moon" (2048 shadow map, tight frustum, the only shadow caster), hemisphere (blue sky / snow bounce), 3 warm point lights on lanterns, emissive amber on prints + shard. Lighting is NEVER cut.
Fog: FogExp2 night blue, tuned so the cabin is barely visible from route start.
Palette: night blue #1B2A4A, snow #E8F1F7, amber #FFB25E, shadow #0D1526, warden teal #2E8B8B.
Two extra lighting/glow passes are mandatory budget items (not optional polish): they make t=8s postcard-quality.

## 9. PERFORMANCE BUDGETS
60fps desktop, ≥50fps mid Android. Draw calls < 100. Total tris < 150k. GLB total < 20 MB, one 2048 atlas + baked normal/AO maps. Particles ≤ 400. Zero allocations in the update loop (pool everything). dt clamp 50ms. WebGL context loss handled. If a budget fails: cut normal-map resolution or tris first, NEVER lighting.

## 10. ASSETS (sculpt → bake → game mesh)
Sculpt high-poly in Blender, bake normal + AO onto the game meshes:
Nimu < 4k tris (bake from ~80k sculpt; run/idle/tumble clips), child silhouette (low-poly, emissive), warden silhouette + eye (low-poly + glow sprite), cabin < 15k, 1 lantern post < 2k (reused ×3), mounds × 3 < 1k each, footprint decal sheet, 1 pine < 6k (reused with variation), shard < 1k, cave mouth < 8k, snow-cave hint room (reused tunnel mesh).
Timebox: all Blender work must finish by end of Day 2. See §19 fallback.

## 11. AUDIO (CC0 only)
Wind loop, crunch steps, dig puff, 3-note reveal chime, sub-bass Warden thump, memory cello/piano swell, ending swell, fail whoosh. Muted until first tap (autoplay policy). Mix: memory swell louder than wind; no clipping; every action has a sound.

## 12. SUBAGENTS (order, one per branch, AC gate, commit)
Stack: 3d-react starter (React + Three.js), TypeScript. States: TITLE → REVEAL → RUN → MEMORY → RESULTS.
1. agent-core: scene, state machine, pointer → raycast, resize, context-loss handling, attract loop, load < 3s on phone. AC: graybox 60fps desktop, loads on phone, title attract loop works, t=8s screenshot passes lighting check.
2. agent-dig: mounds, dig input, decals, first-drift pulse, silhouette-run crowd moment (screen-space animated silhouette or simple animation — no new rig), domino footprint ignition. AC: 10 swipes reveal a print trail, first dig triggers the silhouette run unprompted, no z-fighting, modes never flip mid-gesture.
3. agent-courier: movement curves, slow zones, crevasse fail + hint shot, retry < 1s, Warden shadow sweep at split. AC: route 1 playable start → cabin, tap→move < 100ms, fail→hint→retry < 1s.
4. agent-routes: /data JSON (3 routes × 5 variants), split choice, shards, daily seed, PB, daily leaderboard, "Today's Route" surface. AC: all 15 combos load by seed, today's route starts in 1 tap.
5. agent-memory: cutscenes ≤6s, silhouettes, §5 lines, ending constellation + Warden eye, letterbox, results screen. AC: M1–M3 play once each, skippable after first view, ending holds 1.5s, results shows PB delta + quote + share line.
6. agent-feel: §7 + §8 + §11 + §9. AC: every budget passes on the test phone, audio starts on first tap, memory swell louder than wind, zero dead taps.
7. agent-qa: §14 checklist, 30-min soak, 2 phones, §17.5 WOW gate results. AC: zero console errors, no leaks, WOW gate met (what surprised you / tell a friend / play again).
Agent rules: one agent per branch, small files, commit only after AC passes.

## 13. DEPENDENCIES LOG
(none yet — append here)

## 14. BUG & EDGE-CASE CHECKLIST
Mode flip mid-gesture · multi-touch · swipe off-screen · retry spam during fail anim · dt spike after backgrounding · dispose on retry (leaks) · decal z-fighting · WebGL context loss · audio autoplay (mute till first tap) · iPhone Safari + Android Chrome touch · 20:9 notches · UTC-midnight seed flip mid-run · attract loop restart on visibility change · hint shot skip on tap · ending hold interrupted by resize · leaderboard offline fallback.

## 15. SCHEDULE (calendar)
Day 1 (10–12h): repo init, agents 1–3, route 1 playable by night; let 4 chew overnight. Pawan starts Nimu sculpt only AFTER loop is playable. NON-NEGOTIABLE: by 22:00 Day 1, the loop must be PUBLIC-ready. If the loop works at night, DEPLOY --public Day 1.
Day 2 (10–12h): agents 4–6, Pawan finishes sculpt + bakes (timeboxed to end of day; §19 fallback otherwise), content complete, DEPLOY --public at the latest morning/noon (tiebreaker: earliest publication wins ties; every public day grows metrics).
Day 3 (6–8h): 8–12 playtesters, NO instructions, run §17.5 WOW gate: (1) 8/10 find first memory unprompted, (2) what surprised you — must name silhouette/footprint ignition or Warden shadow, (3) would you tell a friend — need 6/10 yes, (4) play again — need 7/10 yes. Fix first 30 seconds BEFORE anything else. Agent 7 + fixes, redeploy, ENTER via Creator Hub after approval — do not delay entry.
Day 4+ (until Jan 9): growth loop — check RUN analytics daily, make "Today's Route" the default surface, post a 15s vertical reveal clip every 3–4 days (X, Reddit r/WebGames + r/gamedev, RUN Discord, groups), ship small updates that improve first-30s or retention. Updates never reset entry.
Jan 10: freeze features. Verify entry status, public visibility, 2-phone check, zero console errors.
Jan 11, 12:00 PM PT: entries close. Jan 11–15 PT: voting — send short daily reminders to real people (no incentives, no vote trading), keep best clip pinned; winners announced live after Jan 15 noon PT.
Jan 15+: monitor email (spam too); winners respond within 7 days + sign declaration.

## 16. DEFINITION OF DONE (v4)
Public + approved + entered + tested on 2 phones + WOW gate passed (surprise named, 6/10 tell-a-friend, 7/10 play-again) + all §9 budgets green + §13 dependency log updated + daily route + leaderboard live + reveal clip posted.

## 17. 1ST-PLACE PLAYBOOK (the why behind every change)
1st place is won on three things: a genuinely surprising 60 seconds judges feel compelled to show someone, a hook that reads in the first 5 seconds, and a live player base that keeps growing while the judge looks. Every change in v4 serves one of these.
- Surprise in first 30s: silhouette burst from first drift + Warden shadow at split + footprint constellation ending. The judge names it unprompted or we didn't build it right.
- Hook: name + pulsing drift in 1s, attract loop, postcard t=8s frame, load < 3s.
- Audio premium: memory swell, 3-note chime, sub-bass thump. Cheapest "AAA feel" in the plan.
- Metrics: public Day 1–2, Today's Route default, RUN leaderboard, reveal clip cadence, daily analytics.
- Share line: "The snow kept their footprints." on results screen.
- Community Choice: 5 UTC days of voting, real people only, remind daily, never incentivize.

## 18. ART RISK FALLBACK (decide Day 1 22:00)
If Nimu sculpt/bake is not on track at Day 1 22:00: switch ALL hero meshes to stylized low-poly + procedural normals + vertex AO. Keep §8 lighting/fog/palette exactly. Never delay public release for asset detail. The last 20% of time goes to feel/surprise/audio, never to asset detail.
