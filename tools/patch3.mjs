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

// 1. duplicate field from the earlier aborted patch
rep(
  `  private sprinting = false
  private pendingDig: Mound | null = null
  // --- first-run guide ---`,
  `  private sprinting = false
  // --- first-run guide ---`,
  'dedupe pendingDig',
)

// 2. there is no FAIL state — failure is hintOpen while state stays RUN
rep(
  `      if (this.state === 'RESULTS') { this.startRun(); return }
      if (this.state === 'FAIL') { this.retryFromFail(); return }
      if (this.state === 'RUN') this.jumpBuf = 0.16`,
  `      if (this.state === 'RESULTS') { this.startRun(); return }
      if (this.hintOpen) { this.retryFromFail(); return }
      if (this.state === 'RUN') this.jumpBuf = 0.16`,
  'space fail->hint',
)

rep(
  `    if (k === 'r') {
      if (this.state === 'FAIL') this.retryFromFail()
      return
    }`,
  `    if (k === 'r') {
      if (this.hintOpen) this.retryFromFail()
      return
    }`,
  'r key',
)

rep(
  `    if (k === 'escape') {
      if (this.state === 'RUN' || this.state === 'FAIL') this.toTitle()
    }`,
  `    if (k === 'escape') {
      if (this.state === 'RUN') this.toTitle()
    }`,
  'escape',
)

// 3. guide text used the same non-existent state
rep(
  `    } else if (this.state === 'FAIL') {
      text = 'Press R or Space to try again'
    } else if (this.state === 'MEMORY') {`,
  `    } else if (this.hintOpen) {
      text = 'Press R or Space to try again'
    } else if (this.state === 'MEMORY') {`,
  'guide FAIL',
)

fs.writeFileSync(P, s, 'utf8')
console.log(`replacements=${n}`)
if (misses.length) { console.log('MISSES: ' + misses.join(' | ')); process.exitCode = 1 }