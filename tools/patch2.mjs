import fs from 'node:fs'

const P = 'src/game/engine.ts'
let s = fs.readFileSync(P, 'utf8')
const before = s.length
const misses = []
let n = 0

function rep(from, to, label) {
  if (!s.includes(from)) { misses.push(label); return }
  const c = s.split(from).length - 1
  s = s.split(from).join(to)
  n += c
}

// 1 ── state fields ────────────────────────────────────────────────────────────
rep(
  `  private pos = new THREE.Vector3(0, 0, 8)
  private target: THREE.Vector3 | null = null
  private facing = Math.PI`,
  `  private pos = new THREE.Vector3(0, 0, 8)
  private target: THREE.Vector3 | null = null
  private facing = Math.PI
  // --- ground / jump physics ---
  private vy = 0
  private airborne = false
  private groundY = 0
  private groundYSm = 0
  private snowSink = 0
  private jumpBuf = 0
  // --- keyboard ---
  private keys = new Set<string>()
  private keyVX = 0
  private keyVZ = 0
  private inputMode: 'mouse' | 'keys' = 'mouse'
  private sprinting = false
  private pendingDig: Mound | null = null
  // --- first-run guide ---
  private guideEl: HTMLDivElement | null = null
  private controlsEl: HTMLDivElement | null = null
  private guideHideT = 12`,
  'fields',
)

// 2 ── bind keyboard ───────────────────────────────────────────────────────────
rep(
  `    el.addEventListener('webglcontextlost', this.onContextLost, false)
  }`,
  `    el.addEventListener('webglcontextlost', this.onContextLost, false)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
  }`,
  'bind keys',
)

// 3 ── handlers + guide + E-dig ────────────────────────────────────────────────
rep(
  `  private onContextLost = (e: Event): void => {
    e.preventDefault()
  }`,
  `  private onContextLost = (e: Event): void => {
    e.preventDefault()
  }

  private onBlur = (): void => {
    this.keys.clear()
    this.keyVX = 0
    this.keyVZ = 0
    this.sprinting = false
  }

  /**
   * Keyboard scheme, alongside the existing tap/drag:
   *   WASD / arrows walk · Shift sprint · Space jump · E dig · R retry · Esc title
   */
  private onKeyDown = (e: KeyboardEvent): void => {
    const t = e.target as HTMLElement | null
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
    const k = e.key.toLowerCase()

    if (k === 'w' || k === 'a' || k === 's' || k === 'd' ||
        k === 'arrowup' || k === 'arrowleft' || k === 'arrowdown' || k === 'arrowright') {
      this.keys.add(k)
      this.inputMode = 'keys'
      this.target = null
      this.audio.unlock()
      e.preventDefault()
      return
    }
    if (k === 'shift') {
      this.sprinting = true
      this.inputMode = 'keys'
      return
    }
    if (e.code === 'Space' || k === ' ') {
      e.preventDefault()
      this.audio.unlock()
      if (this.state === 'TITLE') { this.startRun(); return }
      if (this.state === 'MEMORY') { if (this.memoryT > 0.8) this.finishMemory(); return }
      if (this.state === 'RESULTS') { this.startRun(); return }
      if (this.state === 'FAIL') { this.retryFromFail(); return }
      if (this.state === 'RUN') this.jumpBuf = 0.16
      return
    }
    if (k === 'e') {
      this.audio.unlock()
      if (this.state === 'TITLE') { this.startRun(); return }
      if (this.state === 'RUN') this.digNearestMound()
      return
    }
    if (k === 'r') {
      if (this.state === 'FAIL') this.retryFromFail()
      return
    }
    if (k === 'escape') {
      if (this.state === 'RUN' || this.state === 'FAIL') this.toTitle()
    }
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase()
    this.keys.delete(k)
    if (k === 'shift') this.sprinting = false
  }

  /** E: dig the nearest mound in reach, or walk to it and dig on arrival. */
  private digNearestMound(): void {
    if (this.state !== 'RUN') return
    let best: Mound | null = null
    let bestD = 3.4
    for (const m of this.mounds) {
      if (m.done) continue
      const d = Math.hypot(m.mesh.position.x - this.pos.x, m.mesh.position.z - this.pos.z)
      if (d < bestD) { bestD = d; best = m }
    }
    if (!best) return
    if (bestD > 0.85) {
      this.target = new THREE.Vector3(best.mesh.position.x, 0, best.mesh.position.z)
      this.pendingDig = best
      return
    }
    this.digOnce(best)
  }

  /** One dig pass — two passes finish a mound, same rule as tapping. */
  private digOnce(m: Mound): void {
    if (m.done) return
    m.progress = Math.min(1, m.progress + 0.5)
    this.activeMound = m
    this.spawnPoof(m.mesh.position.x, 0.3, m.mesh.position.z, 8)
    this.audio.step()
    if (m.progress >= 1) this.completeMound(m)
    else this.pushUi()
  }

  // ---------- first-run guide ----------
  private buildGuide(): void {
    if (this.guideEl || typeof document === 'undefined') return
    const g = document.createElement('div')
    g.className = 'wtsk-guide'
    this.container.appendChild(g)
    this.guideEl = g

    const c = document.createElement('div')
    c.className = 'wtsk-controls'
    c.innerHTML =
      '<b>WASD</b> walk <i>/</i> <b>Shift</b> run <i>/</i> <b>Space</b> jump <i>/</i> <b>E</b> dig' +
      '<span class="wtsk-alt">or tap to walk &amp; dig</span>'
    this.container.appendChild(c)
    this.controlsEl = c
    this.guideHideT = 12
  }

  private updateGuide(dt: number): void {
    if (!this.guideEl) this.buildGuide()
    if (this.controlsEl && this.guideHideT > 0) {
      this.guideHideT -= dt
      if (this.guideHideT <= 0) this.controlsEl.classList.add('wtsk-fade')
    }
    const g = this.guideEl
    if (!g) return
    let text = ''
    if (this.state === 'RUN') {
      if (this.revealedMain && !this.shardCollected && this.shard.group.visible) {
        text = 'Follow the glowing footprints'
      } else if (this.revealedMain || this.revealedLantern || this.revealedShortcut) {
        text = 'Reach the cabin at the top of the valley'
      } else {
        text = 'Dig the glowing snow mounds — tap them or press E'
      }
    } else if (this.state === 'FAIL') {
      text = 'Press R or Space to try again'
    } else if (this.state === 'MEMORY') {
      text = 'Tap or press Space to continue'
    } else if (this.state === 'TITLE') {
      text = 'Tap anywhere — or press Space — to begin'
    }
    if (g.textContent !== text) g.textContent = text
    g.style.opacity = text ? '1' : '0'
  }`,
  'handlers + guide',
)

// 4 ── updateRun: keyboard steering + terrain physics ──────────────────────────
rep(
  `  private updateRun(dt: number): void {
    this.runTime += dt`,
  `  private updateRun(dt: number): void {
    this.runTime += dt
    this.updateGuide(dt)`,
  'guide call',
)

rep(
  `    this.moving = moving
    this.speed01 += ((moving ? 1 : 0) - this.speed01) * Math.min(1, dt * 8)
    this.nimu.group.position.set(this.pos.x, 0, this.pos.z)
    this.nimu.group.rotation.y = this.facing`,
  `    // ---------- keyboard steering (WASD / arrows), camera-relative ----------
    this.jumpBuf = Math.max(0, this.jumpBuf - dt)
    let kx = 0
    let kz = 0
    if (this.keys.has('w') || this.keys.has('arrowup')) kz -= 1
    if (this.keys.has('s') || this.keys.has('arrowdown')) kz += 1
    if (this.keys.has('a') || this.keys.has('arrowleft')) kx -= 1
    if (this.keys.has('d') || this.keys.has('arrowright')) kx += 1
    const keyActive = kx !== 0 || kz !== 0
    if (keyActive) {
      const kl = Math.hypot(kx, kz)
      kx /= kl
      kz /= kl
      const cy = this.camYaw
      const cc = Math.cos(cy)
      const ss = Math.sin(cy)
      this.keyVX = kx * cc - kz * ss
      this.keyVZ = kx * ss + kz * cc
    } else {
      this.keyVX = 0
      this.keyVZ = 0
    }

    if (keyActive) {
      moving = true
      const sprintMul = this.sprinting ? 1.42 : 1
      const sinkMul = 1 - this.snowSink * 2.4
      const sp = speedBase * speedFactor * sprintMul * sinkMul
      this.pos.x += this.keyVX * sp * dt
      this.pos.z += this.keyVZ * sp * dt
      const desiredYaw = Math.atan2(this.keyVX, this.keyVZ)
      let diff = desiredYaw - this.facing
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      const maxTurn = ((240 * Math.PI) / 180) * dt
      this.facing += Math.max(-maxTurn, Math.min(maxTurn, diff))
      this.footstepT -= dt * (sp / 4.5)
      if (this.footstepT <= 0) {
        this.footstepT = this.sprinting ? 0.26 : 0.34
        this.audio.step()
      }
    }

    // E pressed while out of reach: dig the moment we arrive
    if (this.pendingDig) {
      const md = this.pendingDig
      const dd = Math.hypot(md.mesh.position.x - this.pos.x, md.mesh.position.z - this.pos.z)
      if (md.done) {
        this.pendingDig = null
      } else if (dd < 0.8) {
        this.pendingDig = null
        this.digOnce(md)
      } else if (!this.target) {
        this.pendingDig = null
      }
    }

    this.moving = moving
    this.speed01 += ((moving ? 1 : 0) - this.speed01) * Math.min(1, dt * 8)

    // ---------- stand ON the snow: terrain grounding + jump ----------
    const gNow = this.world.terrainY(this.pos.x, this.pos.z)
    this.groundY = gNow
    this.groundYSm += (gNow - this.groundYSm) * Math.min(1, dt * 12)

    const offPath = !(nearLantern || nearMain || nearShortcut || nearRevealed)
    const sinkTarget = offPath ? 0.055 : 0
    this.snowSink += (sinkTarget - this.snowSink) * Math.min(1, dt * 3)

    const footY = this.groundYSm - this.snowSink
    if (this.jumpBuf > 0 && !this.airborne) {
      this.jumpBuf = 0
      this.vy = 5.15
      this.airborne = true
      this.spawnPoof(this.pos.x, footY + 0.05, this.pos.z, 6)
      vibrate(10)
    }

    let py = this.nimu.group.position.y
    if (this.airborne) {
      this.vy -= 15.5 * dt
      py += this.vy * dt
      if (py <= footY) {
        py = footY
        this.vy = 0
        this.airborne = false
        this.spawnPoof(this.pos.x, footY + 0.06, this.pos.z, 9)
        vibrate(8)
      }
    } else {
      const bob = moving ? Math.abs(Math.sin(this.elapsed * 11)) * 0.03 : 0
      py = footY + bob
    }
    this.pos.y = py
    this.nimu.group.position.set(this.pos.x, py, this.pos.z)
    this.nimu.group.rotation.y = this.facing

    // lean with the slope so she reads as walking on snow, not floating
    const aheadY = this.world.terrainY(
      this.pos.x + Math.sin(this.facing) * 0.4,
      this.pos.z + Math.cos(this.facing) * 0.4,
    )
    const leanTarget = Math.max(-0.2, Math.min(0.2, -(aheadY - gNow) * 0.6))
    this.nimu.group.rotation.x += (leanTarget - this.nimu.group.rotation.x) * Math.min(1, dt * 6)`,
  'physics + keys',
)

// 5 ── checkpoint on real ground height ───────────────────────────────────────
rep(
  `      this.lastSafe.set(this.pos.x, 0, this.pos.z)`,
  `      this.lastSafe.set(this.pos.x, this.world.terrainY(this.pos.x, this.pos.z), this.pos.z)`,
  'checkpoint height',
)

// 6 ── ground snap when a run starts ──────────────────────────────────────────
rep(
  `    this.pos.copy(this.startPos)`,
  `    this.pos.copy(this.startPos)
    this.pos.y = this.world.terrainY(this.pos.x, this.pos.z)
    this.groundY = this.pos.y
    this.groundYSm = this.pos.y
    this.vy = 0
    this.airborne = false
    this.snowSink = 0
    this.pendingDig = null
    this.keys.clear()
    this.inputMode = 'mouse'`,
  'start ground snap',
)

fs.writeFileSync(P, s, 'utf8')
console.log(`replacements=${n}  bytes ${before} -> ${s.length}`)
if (misses.length) { console.log('MISSES: ' + misses.join(' | ')); process.exitCode = 1 }