import fs from 'node:fs'

const P = 'src/game/engine.ts'
let s = fs.readFileSync(P, 'utf8')
const before = s.length
let n = 0
const misses = []

function rep(from, to, label) {
  if (!s.includes(from)) { misses.push(label); return }
  const c = s.split(from).length - 1
  s = s.split(from).join(to)
  n += c
}

// ---------------------------------------------------------------- 1. fields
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
  private coyote = 0
  // --- keyboard ---
  private keys = new Set<string>()
  private keyVec = new THREE.Vector2()
  private inputMode: 'mouse' | 'keys' = 'mouse'
  private sprinting = false`,
  'fields',
)

// ------------------------------------------------- 2. keyboard listeners
rep(
  `    el.addEventListener('webglcontextlost', this.onContextLost, false)
  }`,
  `    el.addEventListener('webglcontextlost', this.onContextLost, false)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
  }`,
  'bind keyboards',
)

// ------------------------------------------------- 3. handler bodies
rep(
  `  private onContextLost = (e: Event): void => {
    e.preventDefault()
  }`,
  `  private onContextLost = (e: Event): void => {
    e.preventDefault()
  }

  private onBlur = (): void => {
    this.keys.clear()
    this.keyVec.set(0, 0)
    this.sprinting = false
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const t = e.target as HTMLElement | null
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
    const k = e.key.toLowerCase()
    // movement keys
    if (k === 'w' || k === 'a' || k === 's' || k === 'd' || k === 'arrowup' || k === 'arrowleft' || k === 'arrowdown' || k === 'arrowright') {
      this.keys.add(k)
      this.inputMode = 'keys'
      this.target = null // keyboard takes over from any tap-to-move target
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
      if (this.state === 'RESULTS') { this.retryRun(); return }
      if (this.hintOpen) { this.retryFromFail(); return }
      if (this.state === 'RUN') this.jumpBuf = 0.16
      return
    }
    if (k === 'e') {
      this.audio.unlock()
      if (this.state === 'TITLE') { this.startRun(); return }
      if (this.state === 'RUN') this.digNearestMound()
      return
    }
    if (k === 'escape') {
      if (this.state === 'RUN') this.toTitle()
      return
    }
    if (k === 'r' && this.state === 'RUN') { this.retryFromFail(); return }
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase()
    this.keys.delete(k)
    if (k === 'shift') this.sprinting = false
  }

  /** E key: dig the closest un-dug mound within reach (auto-walks to it first). */
  private digNearestMound(): void {
    if (this.hintOpen) return
    let best: Mound | null = null
    let bestD = 3.2
    for (const m of this.mounds) {
      if (m.done) continue
      const d = Math.hypot(m.mesh.position.x - this.pos.x, m.mesh.position.z - this.pos.z)
      if (d < bestD) { bestD = d; best = m }
    }
    if (!best) return
    if (bestD > 0.62) {
      // out of reach: walk to it, the E press is remembered by walking in
      this.walkTo(best.mesh.position.x, best.mesh.position.z)
      this.pendingDig = best
      return
    }
    this.activeMound = best
    this.digOnce(best)
  }

  /** One dig pass; two passes finish a mound (same rule as tapping). */
  private digOnce(m: Mound): void {
    if (m.done) return
    m.progress = Math.min(1, m.progress + 0.5)
    this.spawnPoof(m.mesh.position.x, 0.25, m.mesh.position.z, 6)
    this.audio.step()
    if (m.progress >= 1) this.completeMound(m)
  }`,
  'key handlers',
)

// --------------------------------- 4. pendingDig + walkTo helper fields
rep(
  `  private activeMound: Mound | null = null`,
  `  private activeMound: Mound | null = null
  private pendingDig: Mound | null = null`,
  'pendingDig field',
)

// ------------------------------------------- 5. updateRun: physics block
rep(
  `    // movement
    const speedBase = 4.5`,
  `    // ---------- keyboard movement (WASD / arrows), tap-to-walk still works ----------
    this.jumpBuf = Math.max(0, this.jumpBuf - dt)
    let kx = 0
    let kz = 0
    if (this.keys.has('w') || this.keys.has('arrowup')) kz -= 1
    if (this.keys.has('s') || this.keys.has('arrowdown')) kz += 1
    if (this.keys.has('a') || this.keys.has('arrowleft')) kx -= 1
    if (this.keys.has('d') || this.keys.has('arrowright')) kx += 1
    const keyActive = kx !== 0 || kz !== 0
    if (keyActive) {
      // camera-relative movement so W is always "away from camera"
      const len = Math.hypot(kx, kz)
      kx /= len
      kz /= len
      const cy = this.camYaw
      const wx = kx * Math.cos(cy) - kz * Math.sin(cy)
      const wz = -kx * Math.sin(cy) - kz * Math.cos(cy)
      this.keyVec.set(wx, wz)
      this.target = null
    } else {
      this.keyVec.set(0, 0)
    }

    // movement
    const speedBase = 4.5`,
  'keyboard movement',
)

rep(
  `    this.moving = moving
    this.speed01 += ((moving ? 1 : 0) - this.speed01) * Math.min(1, dt * 8)
    this.nimu.group.position.set(this.pos.x, 0, this.pos.z)
    this.nimu.group.rotation.y = this.facing`,
  `    // keyboard-driven steering: move along the input vector, turn to face it
    if (this.keyVec.lengthSq() > 0.0001) {
      moving = true
      const sprintMul = this.sprinting ? 1.42 : 1
      const sinkMul = 1 - Math.min(0.34, this.snowSink * 0.55)
      const sp = speedBase * speedFactor * sprintMul * sinkMul
      const step = sp * dt
      this.pos.x += this.keyVec.x * step
      this.pos.z += this.keyVec.y * step
      const desiredYaw = Math.atan2(this.keyVec.x, this.keyVec.y)
      let diff = desiredYaw - this.facing
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      const maxTurn = ((240 * Math.PI) / 180) * dt
      this.facing += Math.max(-maxTurn, Math.min(maxTurn, diff))
      this.footstepT -= dt * (sp / 4.5)
      if (this.footstepT <= 0) {
        this.footstepT = this.sprinting ? 0.24 : 0.34
        this.audio.step()
      }
    }

    // reached a mound that E pointed us at?
    if (this.pendingDig) {
      const pd = Math.hypot(this.pendingDig.mesh.position.x - this.pos.x, this.pendingDig.mesh.position.z - this.pos.z)
      if (pd < 0.6) {
        const target = this.pendingDig
        this.pendingDig = null
        this.activeMound = target
        this.digOnce(target)
      } else if (!this.target && this.keyVec.lengthSq() === 0) {
        this.pendingDig = null
      }
    }

    this.moving = moving
    this.speed01 += ((moving ? 1 : 0) - this.speed01) * Math.min(1, dt * 8)

    // ---------- ground physics: stand ON the snow, never inside it ----------
    const groundNow = this.world.terrainY(this.pos.x, this.pos.z)
    this.groundY = groundNow
    // smooth the visual bob so steps don't jitter the camera
    const gk = Math.min(1, dt * 12)
    this.groundYSm += (groundNow - this.groundYSm) * gk

    // deep snow: off-path the character presses down a little
    const onPath = nearLantern || nearMain || nearShortcut || nearRevealed
    const sinkTarget = onPath ? 0 : 0.055
    this.snowSink += (sinkTarget - this.snowSink) * Math.min(1, dt * 3)

    const footY = this.groundYSm - this.snowSink
    if (this.jumpBuf > 0 && !this.airborne) {
      this.jumpBuf = 0
      this.vy = 5.15
      this.airborne = true
      this.audio.step()
      vibrate(12)
    }
    let y = this.nimu.group.position.y
    if (this.airborne) {
      this.vy -= 15.5 * dt
      y += this.vy * dt
      if (y <= footY) {
        y = footY
        this.vy = 0
        this.airborne = false
        this.spawnPoof(this.pos.x, footY + 0.06, this.pos.z, 8)
        vibrate(8)
      }
    } else {
      // follow terrain instantly on the ground; add a tiny run bob
      const bob = this.moving ? Math.abs(Math.sin(this.elapsed * 11)) * 0.035 : 0
      y = footY + bob
    }
    this.pos.y = y
    this.nimu.group.position.set(this.pos.x, y, this.pos.z)
    this.nimu.group.rotation.y = this.facing
    // lean into the slope a touch (reads as "walking on snow", not sliding)
    const aheadY = this.world.terrainY(this.pos.x + Math.sin(this.facing) * 0.35, this.pos.z + Math.cos(this.facing) * 0.35)
    const slopeTarget = Math.max(-0.22, Math.min(0.22, -(aheadY - groundNow) * 0.5))
    this.nimu.group.rotation.x += (slopeTarget - this.nimu.group.rotation.x) * Math.min(1, dt * 6)`,
  'ground physics',
)

// ------------------------------- 6. remove old hardcoded ground set (now dead)
rep(
  `    this.nimu.group.position.set(this.pos.x, 0, this.pos.z)
    this.nimu.group.rotation.y = this.facing`,
  `    // (ground placement now handled above, on terrain)
  `,
  'remove old ground set',
)

// ------------------------------- 7. keep camera above the snow surface
rep(
  `    const desired = this.tmpV.set(this.pos.x + orbitX + shX, Math.max(0.85, this.pos.y + orbitY), this.pos.z + orbitZ + shZ)`,
  `    const camFloor = this.world.terrainY(this.pos.x + orbitX + shX, this.pos.z + orbitZ + shZ) + 0.95
    const desired = this.tmpV.set(this.pos.x + orbitX + shX, Math.max(camFloor, this.pos.y + orbitY), this.pos.z + orbitZ + shZ)`,
  'camera floor',
)

// ------------------------------- 8. cleanup listeners
rep(
  `    window.removeEventListener('resize', this.onResize)`,
  `    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)`,
  'cleanup listeners',
)

// ------------------------------- 9. ground snap at spawn/reset
rep(
  `    this.nimu.group.position.copy(this.pos)
    this.nimu.group.rotation.set(0, Math.PI, 0)`,
  `    this.pos.y = this.world.terrainY(this.pos.x, this.pos.z)
    this.groundYSm = this.pos.y
    this.groundY = this.pos.y
    this.vy = 0
    this.airborne = false
    this.nimu.group.position.copy(this.pos)
    this.nimu.group.rotation.set(0, Math.PI, 0)`,
  'spawn ground snap',
)

fs.writeFileSync(P, s, 'utf8')
console.log(`replacements=${n}  bytes ${before} -> ${s.length}`)
if (misses.length) { console.log('MISSES: ' + misses.join(', ')); process.exitCode = 1 }