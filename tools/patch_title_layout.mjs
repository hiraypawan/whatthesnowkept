import fs from 'node:fs'

const P = 'src/game/engine.ts'
let src = fs.readFileSync(P, 'utf8')
const crlf = src.includes('\r\n')
if (crlf) src = src.replace(/\r\n/g, '\n')

const edits = [
  {
    name: 'controls-strip-only-in-run',
    from: `    if (this.controlsEl && this.guideHideT > 0) {
      this.guideHideT -= dt
      if (this.guideHideT <= 0) this.controlsEl.classList.add('wtsk-fade')
    }`,
    to: `    if (this.controlsEl && this.guideHideT > 0) this.guideHideT -= dt
    // The control strip is a gameplay affordance: never on the title screen,
    // where React already draws the prompt, HOW TO PLAY and TODAY'S ROUTE.
    if (this.controlsEl) {
      this.controlsEl.classList.toggle('wtsk-fade', this.state !== 'RUN' || this.guideHideT <= 0)
    }`,
  },
  {
    name: 'no-title-guide-pill',
    from: `    } else if (this.state === 'TITLE') {
      text = 'Tap anywhere — or press Space — to begin · WASD to walk'
    }`,
    to: `    }
    // state === 'TITLE' yields no pill: the React title block already shows the
    // prompt and key hints, and this pill overlapped HOW TO PLAY + TODAY'S ROUTE
    // (measured 143x14px overlap on all five viewports).`,
  },
  {
    name: 'reframe-title-camera',
    from: `      const desired = this.tmpV.set(0.72 + Math.sin(this.elapsed * 0.25) * 0.4, 1.28 + Math.sin(this.elapsed * 0.4) * 0.05, 11.55)
      this.camera.position.lerp(desired, Math.min(1, dt * 2))
      this.camTarget.lerp(this.tmpV.set(0, 0.74, 8), Math.min(1, dt * 3))`,
    to: `      // Pulled back and looking above her head so Nimu sits BELOW the title and
      // tagline column instead of covering it (was 140x33px overlap at 1024x640).
      const desired = this.tmpV.set(0.72 + Math.sin(this.elapsed * 0.25) * 0.4, 1.62 + Math.sin(this.elapsed * 0.4) * 0.05, 13.4)
      this.camera.position.lerp(desired, Math.min(1, dt * 2))
      this.camTarget.lerp(this.tmpV.set(0, 1.06, 8), Math.min(1, dt * 3))`,
  },
]

let ok = 0
for (const e of edits) {
  const n = src.split(e.from).length - 1
  if (n !== 1) {
    console.log(`FAIL ${e.name}: matched ${n} times`)
    continue
  }
  src = src.replace(e.from, () => e.to)
  ok++
  console.log(`ok   ${e.name}`)
}

if (ok === edits.length) {
  fs.writeFileSync(P, src, 'utf8')
  console.log(`\nwrote ${P} (source was ${crlf ? 'CRLF' : 'LF'}, saved LF)`)
} else {
  console.log('\nABORTED — nothing written')
  process.exit(1)
}