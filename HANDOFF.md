# What the Snow Kept — handoff

State: playable loop complete (TITLE → RUN → MEMORY → ENDING → RESULTS), daily variant, PB delta, fail/hint/retry, mobile touch, attract loop, audio, **daily leaderboard (local + remote adapter hook)**.

## Verified green (last run)
- `node test/qa.mjs` → 20/20 PASS (desktop 1280x800 + mobile 390x844 touch)
- `npm run build` → tsc + vite OK (714 kB js, 194 kB gzip)
- `node test/fps.mjs` → ~106 fps desktop (D3D11)
- `node test/attract.mjs` → attract loop lit 8/8, tap starts RUN, no console errors
- Screenshots: `.freepi/screenshots/q04-mobile-title.png`, `q05-mobile-run.png`, `q01-fail-hint.png`, `q02-results-first.png`, `q03-results-pb.png`

## Fixes made this session (engine.ts)
1. Tap-dig could leave a mound stuck at progress 1 without completing (`done` stayed false). Now `onPointerUp` completes whenever progress >= 1, and a tap adds 0.5 (two taps finish a mound).
2. Hazard kill radius was larger than the visible hole (0.8*scale+0.35). Now `0.78*min(scale,1.6)+0.06`, matching the ring.
3. qa.mjs hazard walk point moved to (1.5,-25.4) so it is outside the Long Night variant's bigger hazard radius.
4. **Daily leaderboard added** — `src/game/leaderboard.ts`: UTC-day + variant keyed top-5 board in localStorage, RESULTS shows "TODAY'S FIVE" with the player's run marked; §14 offline fallback covered.

## Remote leaderboard wiring (when RUN SDK / backend exists)
Set `window.__WTSK_LEADERBOARD__ = { submit(day, variantId, time), top(day, variantId) }` before load
(see `src/game/leaderboard.ts`). Local board keeps working as fallback.

## Not built yet / blocked on human steps
- Install + `rundot login`, then `rundot deploy --public` (CLI not installed on this machine yet; needs Pawan's credentials).
- Jam entry via Creator Hub (human only — never automate).
- Phone testing on 2 real devices, 30-min soak, WOW gate with playtesters.
