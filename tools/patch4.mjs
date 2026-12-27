import fs from 'node:fs'

const P = 'src/game/engine.ts'
let s = fs.readFileSync(P, 'utf8')
const misses = []
let n = 0

function rep(from, to, label) {
  if (!s.includes(from)) { misses.push(label); return }
  n += s.split(from).length - 1
  s = s.split(from).join(to)
}

// guide must run in EVERY state, not just RUN
rep(
  `    if (this.hitstop > 0) {
      this.hitstop -= dt
      this.renderer.render(this.scene, this.camera)
      return
    }`,
  `    if (this.hitstop > 0) {
      this.hitstop -= dt
      this.updateGuide(dt)
      this.renderer.render(this.scene, this.camera)
      return
    }

    this.updateGuide(dt)`,
  'guide in loop',
)

// guide wording: mention tap AND keys on the title card
rep(
  `      text = 'Tap anywhere — or press Space — to begin'`,
  `      text = 'Tap anywhere — or press Space — to begin · WASD to walk'`,
  'title text',
)

fs.writeFileSync(P, s, 'utf8')
console.log(`replacements=${n}${misses.length ? ' MISSES: ' + misses.join(' | ') : ''}`)
if (misses.length) process.exitCode = 1