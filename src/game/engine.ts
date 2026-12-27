import * as THREE from 'three'
import routesData from '../../data/routes.json'
import variantsData from '../../data/variants.json'
import { GameAudio, vibrate } from './audio'
import { createChildSilhouette, createNimu, createShard, type ChildSilhouette, type Nimu, type Shard } from './actors'
import { createWorld, distToPath, sampleCurve, type World } from './world'
import { makeFootprintTexture, makeGlowTexture } from './textures'
import { getBoard, submitRun, type BoardRow } from './leaderboard'

export type GameState = 'TITLE' | 'RUN' | 'MEMORY' | 'ENDING' | 'RESULTS'

export const MEMORY_LINES = [
  'This way, big friend. Almost home.',
  'The storm took the lanterns. It did not take us.',
  'The mountain never forgot us. Tonight we remember it back.',
]

export const SHARE_LINE = 'The snow kept their footprints.'

export interface UiSnapshot {
  state: GameState
  variantName: string
  memories: number[]
  memoryIndex: number
  quote: string
  canSkip: boolean
  time: number
  best: number | null
  pbDelta: number | null
  hint: boolean
  endingCard: boolean
  board: BoardRow[]
  boardRank: number | null
  mission: { title: string; steps: { label: string; done: boolean }[] }
}

interface FootprintInst {
  x: number
  z: number
  yaw: number
  revealAt: number
  done: boolean
}

interface Mound {
  mesh: THREE.Mesh
  glow: THREE.Sprite
  base: number
  progress: number
  scale: number
  done: boolean
  reveals: string
  index: number
  pulse: boolean
}

type ListName = 'main' | 'lantern' | 'shortcut'

const LS_MEM = 'wtsk:memories'
const LS_SEEN = 'wtsk:seen'

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}
function lsSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* noop */
  }
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t)
}

export class SnowGame {
  private container: HTMLElement
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private audio = new GameAudio()
  private world: World
  private nimu: Nimu
  private child: ChildSilhouette
  private shard: Shard
  private raycaster = new THREE.Raycaster()
  private clock = new THREE.Clock()
  private raf = 0
  private disposed = false
  private onUi: (ui: UiSnapshot) => void

  // route data
  private variant: (typeof variantsData)[number]
  private variantIndex: number
  private dayIndex = 0
  private mainPts: THREE.Vector3[]
  private lanternPts: THREE.Vector3[]
  private shortcutPts: THREE.Vector3[]
  private startPos = new THREE.Vector3(0, 0, 8)
  private splitPos = new THREE.Vector2(-2, -19)
  private cabinPos = new THREE.Vector2(0, -40.5)
  private hazardBase: Array<[number, number]> = []

  // state
  private state: GameState = 'TITLE'
  private runTime = 0
  private elapsed = 0
  private memories: number[] = lsGet<number[]>(LS_MEM, [])
  private seen: number[] = lsGet<number[]>(LS_SEEN, [])
  private memoryIndex = 0
  private memoryT = 0
  private memoryQuote = ''
  private memoryActive = false
  private endingT = 0
  private endingCard = false
  private hintOpen = false
  private timeScaleFail = 0
  private failing = false
  private failT = 0
  private hitstop = 0
  private titleT = 0
  private lastUiKey = ''

  // player
  private pos = new THREE.Vector3(0, 0, 8)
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
  // --- first-run guide ---
  private guideEl: HTMLDivElement | null = null
  private controlsEl: HTMLDivElement | null = null
  private guideHideT = 12
  private speed01 = 0
  private turnRate = 0
  private lastSafe = new THREE.Vector3(0, 0, 8)
  private safeSaveT = 0
  private footstepT = 0
  private revealedMain = false
  private revealedLantern = false
  private revealedShortcut = false
  private splitSeen = false
  private shardCollected = false
  private failCount = 0

  // camera
  private camTarget = new THREE.Vector3(0, 0.72, 8)
  private camShake = 0
  private camTitle = new THREE.Vector3(1.75, 1.62, 4.55)

  // footprints
  private fpMesh: THREE.InstancedMesh
  private fpLists: Record<ListName, FootprintInst[]> = { main: [], lantern: [], shortcut: [] }
  private fpDirty = true
  private dummy = new THREE.Object3D()
  private tmpColor = new THREE.Color()

  // mounds
  private mounds: Mound[] = []
  private moundMeshes: THREE.Mesh[] = []
  private firstDig = false

  // hazards
  private hazards: Array<{ mesh: THREE.Mesh; ring: THREE.Mesh; x: number; z: number; r: number }> = []
  private hazardGroup = new THREE.Group()

  // silhouette run
  private childRunT = -1
  private childRunPts: THREE.Vector3[] = []

  // warden shadow
  private shadowMesh: THREE.Mesh
  private shadowT = -1
  private tealFlash: THREE.Sprite
  private wardenEye: THREE.Mesh
  private wardenEyeGlow: THREE.Sprite

  // constellation
  private constellation: THREE.Sprite[] = []
  private constellationT = -1

  // particles
  private pCount = 400
  private pGeo: THREE.BufferGeometry
  private pPos: Float32Array
  private pVel: Float32Array
  private pLife: Float32Array
  private pMaxLife: Float32Array
  private pHead = 0
  private pMat: THREE.PointsMaterial

  // pointer
  private pointerId: number | null = null
  private downX = 0
  private downY = 0
  private pointerMode: 'none' | 'dig' | 'move' = 'none'
  private pointerLocked = false
  private activeMound: Mound | null = null
  private pendingDig: Mound | null = null
  private lastPX = 0
  private lastPY = 0
  // camera orbit / zoom (mouse drag, touch drag, wheel, pinch)
  private camYaw = 0
  private camPitch = 0
  private camZoom = 1
  private camYawT = 0
  private camPitchT = 0
  private camZoomT = 1
  private pointers = new Map<number, { x: number; y: number }>()
  private pinchDist = 0
  private tmpV2 = new THREE.Vector3()
  private moving = false
  private orbitHoldT = 0

  // lights
  private moon: THREE.DirectionalLight
  private hemi: THREE.HemisphereLight

  private tmpV = new THREE.Vector3()

  constructor(container: HTMLElement, onUi: (ui: UiSnapshot) => void) {
    this.container = container
    this.onUi = onUi

    const dayIndex = Math.floor(Date.now() / 86400000)
    this.dayIndex = dayIndex
    this.variantIndex = ((dayIndex % variantsData.length) + variantsData.length) % variantsData.length
    this.variant = variantsData[this.variantIndex]

    const route = routesData.routes[0]
    this.mainPts = sampleCurve(route.main as Array<[number, number]>, 46)
    this.lanternPts = sampleCurve(route.lantern as Array<[number, number]>, 30)
    this.shortcutPts = sampleCurve(route.shortcut as Array<[number, number]>, 30)
    this.startPos.set(route.start[0], 0, route.start[1])
    this.splitPos.set(route.split[0], route.split[1])
    this.cabinPos.set(route.cabin[0], route.cabin[1])
    this.hazardBase = route.hazards as Array<[number, number]>

    // renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08 - this.variant.darkness
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.touchAction = 'none'
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#1B2A4A')
    this.scene.fog = new THREE.FogExp2('#1B2A4A', this.variant.fog)

    this.camera = new THREE.PerspectiveCamera(48, (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight), 0.1, 220)
    this.camera.position.copy(this.camTitle)
    this.camera.lookAt(this.camTarget)

    // lights
    this.hemi = new THREE.HemisphereLight('#7fa6dd', '#dbe8f2', 0.75)
    this.scene.add(this.hemi)
    const ambient = new THREE.AmbientLight('#31456b', 0.45)
    this.scene.add(ambient)
    this.moon = new THREE.DirectionalLight('#c4dcff', 1.85 * (1 - this.variant.darkness))
    this.moon.position.set(14, 24, 10)
    this.moon.target.position.set(0, 0, -18)
    this.moon.castShadow = true
    this.moon.shadow.mapSize.set(2048, 2048)
    this.moon.shadow.camera.left = -24
    this.moon.shadow.camera.right = 24
    this.moon.shadow.camera.top = 34
    this.moon.shadow.camera.bottom = -34
    this.moon.shadow.camera.near = 2
    this.moon.shadow.camera.far = 80
    this.moon.shadow.bias = -0.0005
    this.moon.shadow.normalBias = 0.03
    this.scene.add(this.moon)
    this.scene.add(this.moon.target)

    // world
    this.world = createWorld(this.scene, this.lanternPts, this.shortcutPts)

    // actors
    this.nimu = createNimu()
    this.nimu.group.position.copy(this.pos)
    this.scene.add(this.nimu.group)

    // warm character key light so Nimu always reads against the snow
    const heroLight = new THREE.PointLight('#ffe2bd', 2.6, 7, 2)
    heroLight.position.set(0.6, 1.9, 1.4)
    this.nimu.group.add(heroLight)

    this.child = createChildSilhouette()
    this.scene.add(this.child.group)

    this.shard = createShard()
    const routeShard = route.shard as [number, number]
    this.shard.group.position.set(routeShard[0], 0, routeShard[1])
    this.scene.add(this.shard.group)

    // footprint instanced mesh
    this.fpLists.main = this.buildFootprints(this.mainPts, 1, 2)
    this.fpLists.lantern = this.buildFootprints(this.lanternPts, 1, 1)
    this.fpLists.shortcut = this.buildFootprints(this.shortcutPts, 1, 1)
    const total = this.fpLists.main.length + this.fpLists.lantern.length + this.fpLists.shortcut.length
    const fpGeo = new THREE.PlaneGeometry(0.5, 0.76)
    fpGeo.rotateX(-Math.PI / 2)
    const fpMat = new THREE.MeshBasicMaterial({
      map: makeFootprintTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      toneMapped: false,
    })
    this.fpMesh = new THREE.InstancedMesh(fpGeo, fpMat, total)
    this.fpMesh.frustumCulled = false
    this.fpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.applyFootprintMatrices(true)
    this.scene.add(this.fpMesh)

    // hazards
    this.scene.add(this.hazardGroup)
    this.buildHazards()

    // mounds
    this.buildMounds()

    // warden shadow
    const shadowGeo = new THREE.CircleGeometry(16, 36)
    shadowGeo.rotateX(-Math.PI / 2)
    this.shadowMesh = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: '#03070f', transparent: true, opacity: 0, depthWrite: false }),
    )
    this.shadowMesh.position.set(-40, 0.35, this.splitPos.y)
    this.shadowMesh.scale.set(1, 1, 0.7)
    this.shadowMesh.visible = false
    this.scene.add(this.shadowMesh)

    this.tealFlash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: makeGlowTexture('rgba(120,255,245,1)', 'rgba(46,139,139,0)'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    this.tealFlash.position.set(this.splitPos.x, 0.8, this.splitPos.y)
    this.tealFlash.scale.setScalar(2)
    this.scene.add(this.tealFlash)

    // warden eye at cave
    this.wardenEye = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#8ffbf2' }),
    )
    this.wardenEye.position.set(-5.2, 1.5, -42.0)
    this.wardenEye.visible = false
    this.scene.add(this.wardenEye)
    this.wardenEyeGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: makeGlowTexture('rgba(140,255,248,1)', 'rgba(46,139,139,0)'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    this.wardenEyeGlow.position.copy(this.wardenEye.position)
    this.wardenEyeGlow.scale.setScalar(5)
    this.scene.add(this.wardenEyeGlow)

    // particles
    this.pPos = new Float32Array(this.pCount * 3)
    this.pVel = new Float32Array(this.pCount * 3)
    this.pLife = new Float32Array(this.pCount)
    this.pMaxLife = new Float32Array(this.pCount)
    for (let i = 0; i < this.pCount; i++) {
      this.pPos[i * 3 + 1] = -100
      this.pLife[i] = 0
    }
    this.pGeo = new THREE.BufferGeometry()
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3))
    this.pMat = new THREE.PointsMaterial({
      map: makeGlowTexture(),
      color: '#FFD9A8',
      size: 0.22,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })
    const points = new THREE.Points(this.pGeo, this.pMat)
    points.frustumCulled = false
    this.scene.add(points)

    // constellation sprites (pooled, hidden until ending)
    const cGlow = makeGlowTexture()
    for (let i = 0; i < 200; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: cGlow, color: '#FFB25E', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
      )
      s.visible = false
      this.scene.add(s)
      this.constellation.push(s)
    }

    // events
    this.bindEvents()
    this.loop = this.loop.bind(this)

    // init title state
    this.state = 'TITLE'
    this.pos.copy(this.startPos)
    this.pos.y = this.world.terrainY(this.pos.x, this.pos.z)
    this.groundY = this.pos.y
    this.groundYSm = this.pos.y
    this.vy = 0
    this.airborne = false
    this.snowSink = 0
    this.pendingDig = null
    this.keys.clear()
    this.inputMode = 'mouse'
    this.nimu.group.position.copy(this.pos)
    this.nimu.group.rotation.y = 0
    this.camYaw = 0
    this.camYawT = 0
    this.pushUi()
    ;(window as unknown as { __WTSK__?: SnowGame }).__WTSK__ = this
    this.raf = requestAnimationFrame(this.loop)
  }

  // ---------- construction helpers ----------
  private buildFootprints(pts: THREE.Vector3[], step: number, skipStart: number): FootprintInst[] {
    const out: FootprintInst[] = []
    let side = 1
    for (let idx = skipStart; idx < pts.length; idx += step) {
      const p = pts[Math.min(pts.length - 1, idx)]
      const next = pts[Math.min(pts.length - 1, idx + 1)]
      const dx = next.x - p.x
      const dz = next.z - p.z
      const len = Math.hypot(dx, dz) || 1
      const nx = -dz / len
      const nz = dx / len
      const off = 0.16 * side
      side *= -1
      out.push({
        x: p.x + nx * off,
        z: p.z + nz * off,
        yaw: Math.atan2(dx, dz),
        revealAt: -1,
        done: false,
      })
    }
    return out
  }

  private buildHazards(): void {
    const scale = this.variant.hazardScale
    const positions: Array<[number, number]> = this.hazardBase.map(([x, z]) => [x, z])
    if (scale > 1.5) {
      positions.push([1.2, -23.2], [2.6, -25.0])
    }
    for (const [x, z] of positions) {
      const geo = new THREE.CircleGeometry(0.86 * Math.min(scale, 1.6), 22)
      geo.rotateX(-Math.PI / 2)
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: '#04070e', transparent: true, opacity: 0.96, depthWrite: false }),
      )
      mesh.position.set(x, 0.045, z)
      const ringGeo = new THREE.RingGeometry(0.82 * Math.min(scale, 1.6), 0.98 * Math.min(scale, 1.6), 22)
      ringGeo.rotateX(-Math.PI / 2)
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#2E8B8B', transparent: true, opacity: 0.55, depthWrite: false }))
      ring.position.set(x, 0.05, z)
      this.hazardGroup.add(mesh, ring)
      this.hazards.push({ mesh, ring, x, z, r: 0.78 * Math.min(scale, 1.6) + 0.06 })
    }
  }

  private shuffleHazards(): void {
    for (const h of this.hazards) {
      const tx = h.x + (Math.random() - 0.5) * 0.8
      const tz = h.z + (Math.random() - 0.5) * 0.8
      h.x = tx
      h.z = tz
      h.mesh.position.set(tx, 0.045, tz)
      h.ring.position.set(tx, 0.05, tz)
    }
  }

  private buildMounds(): void {
    const route = routesData.routes[0]
    const moundGeo = new THREE.SphereGeometry(0.78, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2)
    const glowTex = makeGlowTexture()
    route.mounds.forEach((m, i) => {
      const mat = new THREE.MeshStandardMaterial({
        color: '#E8F1F7',
        roughness: 0.65,
        emissive: new THREE.Color('#7a4a1e'),
        emissiveIntensity: 0.35,
      })
      const mesh = new THREE.Mesh(moundGeo, mat)
      mesh.scale.set(1, 0.55, 1)
      mesh.position.set(m.pos[0], 0, m.pos[1])
      mesh.castShadow = true
      mesh.receiveShadow = true
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTex, color: '#FFB25E', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
      )
      glow.position.set(m.pos[0], 0.42, m.pos[1])
      glow.scale.setScalar(1.9)
      this.scene.add(mesh, glow)
      mesh.userData.moundIndex = i
      this.moundMeshes.push(mesh)
      this.mounds.push({
        mesh,
        glow,
        base: 1,
        progress: 0,
        scale: 1,
        done: false,
        reveals: m.reveals,
        index: i,
        pulse: i === 0,
      })
    })
  }

  // ---------- UI ----------
  private snapshot(): UiSnapshot {
    const pbKey = `wtsk:pb:${this.variant.id}`
    const best = lsGet<number | null>(pbKey, null)
    return {
      state: this.state,
      variantName: this.variant.name,
      memories: [...this.memories],
      memoryIndex: this.memoryIndex,
      quote: this.memoryQuote,
      canSkip: this.seen.includes(this.memoryIndex),
      time: this.runTime,
      best,
      pbDelta: null,
      hint: this.hintOpen,
      endingCard: this.endingCard,
      board: getBoard(this.dayIndex, this.variant.id),
      boardRank: null,
      mission: {
        title:
          this.memories.length >= 3
            ? 'The mountain answers'
            : `Memory ${(this.state === 'MEMORY' ? this.memoryIndex : Math.min(this.memories.length, 2)) + 1} of 3`,
        steps: [
          { label: 'Dig the glowing mounds', done: this.firstDig },
          {
            label: 'Follow the glowing trail',
            done: this.revealedMain || this.revealedLantern || this.revealedShortcut,
          },
          { label: 'Reach the cabin', done: this.state !== 'RUN' && this.state !== 'TITLE' },
          { label: 'Recover all 3 memories', done: this.memories.length >= 3 },
        ],
      },
    }
  }

  private pushUi(extra?: Partial<UiSnapshot>): void {
    const snap = { ...this.snapshot(), ...extra }
    const key = JSON.stringify(snap)
    if (key === this.lastUiKey) return
    this.lastUiKey = key
    this.onUi(snap)
  }

  // ---------- events ----------
  private bindEvents(): void {
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onPointerDown)
    el.addEventListener('pointermove', this.onPointerMove)
    el.addEventListener('pointerup', this.onPointerUp)
    el.addEventListener('pointercancel', this.onPointerUp)
    window.addEventListener('resize', this.onResize)
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize())
      this.resizeObserver.observe(this.container)
    }
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('wheel', this.onWheel, { passive: false })
    el.addEventListener('webglcontextlost', this.onContextLost, false)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
  }

  private resizeObserver: ResizeObserver | null = null
  private debugCam: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null
  /** Exposed for screenshot/verification tooling only. */
  readonly THREE = { Raycaster: THREE.Raycaster, Vector2: THREE.Vector2, Vector3: THREE.Vector3 }

  private onContextLost = (e: Event): void => {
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
    if (k === 'r') {
      if (this.hintOpen) this.retryFromFail()
      return
    }
    if (k === 'escape') {
      if (this.state === 'RUN') this.toTitle()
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
    if (this.controlsEl && this.guideHideT > 0) this.guideHideT -= dt
    // The control strip is a gameplay affordance: never on the title screen,
    // where React already draws the prompt, HOW TO PLAY and TODAY'S ROUTE.
    if (this.controlsEl) {
      this.controlsEl.classList.toggle('wtsk-fade', this.state !== 'RUN' || this.guideHideT <= 0)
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
    } else if (this.hintOpen) {
      text = 'Press R or Space to try again'
    } else if (this.state === 'MEMORY') {
      text = 'Tap or press Space to continue'
    }
    // state === 'TITLE' yields no pill: the React title block already shows the
    // prompt and key hints, and this pill overlapped HOW TO PLAY + TODAY'S ROUTE
    // (measured 143x14px overlap on all five viewports).
    if (g.textContent !== text) g.textContent = text
    g.style.opacity = text ? '1' : '0'
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth
    const h = this.container.clientHeight || window.innerHeight
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
  }

  private setPointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointerNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
  }
  private pointerNdc = new THREE.Vector2()

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    this.audio.unlock()
    this.camZoomT = Math.max(0.5, Math.min(1.75, this.camZoomT * Math.exp(e.deltaY * 0.0012)))
  }

  private pinchDistance(): number {
    const pts = [...this.pointers.values()]
    if (pts.length < 2) return 0
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock()
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2) {
      // two fingers: pinch zoom + two-finger orbit, cancel any active gesture
      this.pinchDist = this.pinchDistance()
      this.pointerId = null
      this.pointerMode = 'none'
      this.activeMound = null
      this.pointerLocked = false
      this.lastPX = e.clientX
      this.lastPY = e.clientY
      return
    }
    if (this.pointers.size > 2) return
    if (this.pointerId !== null) return // ignore multi-touch secondary pointers
    this.pointerId = e.pointerId
    this.downX = e.clientX
    this.downY = e.clientY
    this.lastPX = e.clientX
    this.lastPY = e.clientY
    this.pointerLocked = false
    this.pointerMode = 'none'
    this.activeMound = null

    // right mouse / middle mouse always orbits the camera
    if (e.button === 2 || e.button === 1) {
      this.pointerMode = 'move'
      this.pointerLocked = true
      return
    }

    if (this.state === 'TITLE') {
      this.startRun()
      return
    }
    if (this.state === 'MEMORY') {
      if (this.memoryT > 0.8) this.finishMemory()
      return
    }
    if (this.hintOpen) {
      this.retryFromFail()
      return
    }
    if (this.state !== 'RUN') return

    // test mound hit
    this.setPointerNdc(e)
    this.raycaster.setFromCamera(this.pointerNdc, this.camera)
    const hitMounds = this.raycaster.intersectObjects(this.moundMeshes, false)
    if (hitMounds.length > 0) {
      const idx = hitMounds[0].object.userData.moundIndex as number
      const m = this.mounds[idx]
      if (m && !m.done) {
        this.pointerMode = 'dig'
        this.activeMound = m
        return
      }
    }
    // move
    this.pointerMode = 'move'
    const hit = new THREE.Vector3()
    this.raycaster.ray.intersectPlane(this.groundPlane, hit)
    if (hit) {
      hit.x = Math.max(-15, Math.min(15, hit.x))
      hit.z = Math.max(-39.6, Math.min(10.5, hit.z))
      this.target = new THREE.Vector3(hit.x, 0, hit.z)
      this.pointerLocked = true
    }
  }
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

  private onPointerMove = (e: PointerEvent): void => {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size >= 2) {
      // pinch zoom + two-finger orbit (any state, so it works everywhere)
      const d = this.pinchDistance()
      if (this.pinchDist > 0 && d > 0) {
        this.camZoomT = Math.max(0.5, Math.min(1.75, this.camZoomT * (this.pinchDist / d)))
      }
      this.pinchDist = d
      const mdx = e.clientX - this.lastPX
      const mdy = e.clientY - this.lastPY
      this.lastPX = e.clientX
      this.lastPY = e.clientY
      this.camYawT -= mdx * 0.004
      this.camPitchT = Math.max(-0.25, Math.min(0.6, this.camPitchT + mdy * 0.003))
      if (Math.abs(mdx) + Math.abs(mdy) > 1) this.orbitHoldT = 2.4
      return
    }
    if (e.pointerId !== this.pointerId) return
    if (this.state !== 'RUN' || this.hintOpen) return
    const dx = e.clientX - this.downX
    const dy = e.clientY - this.downY
    const dist = Math.hypot(dx, dy)
    if (!this.pointerLocked) {
      if (dist > 8) {
        this.pointerLocked = true
      } else {
        return
      }
    }
    if (this.pointerMode === 'dig' && this.activeMound) {
      const moveDist = Math.hypot(e.clientX - this.lastPX, e.clientY - this.lastPY)
      this.lastPX = e.clientX
      this.lastPY = e.clientY
      if (!this.activeMound.done) {
        this.activeMound.progress = Math.min(1, this.activeMound.progress + moveDist / 300)
        if (moveDist > 4 && Math.random() < 0.35) {
          this.spawnPoof(this.activeMound.mesh.position.x, 0.25, this.activeMound.mesh.position.z, 1)
        }
        if (this.activeMound.progress >= 1) this.completeMound(this.activeMound)
      }
      return
    }
    if (this.pointerMode === 'move') {
      // drag = orbit the camera around Nimu
      const mdx = e.clientX - this.lastPX
      const mdy = e.clientY - this.lastPY
      this.lastPX = e.clientX
      this.lastPY = e.clientY
      this.camYawT -= mdx * 0.006
      this.camPitchT = Math.max(-0.25, Math.min(0.6, this.camPitchT + mdy * 0.004))
      if (Math.abs(mdx) + Math.abs(mdy) > 1) this.orbitHoldT = 2.4
    }
  }

  private onPointerUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId)
    if (this.pointers.size < 2) {
      this.pinchDist = 0
      const pts = [...this.pointers.values()]
      if (pts.length === 1) {
        this.lastPX = pts[0].x
        this.lastPY = pts[0].y
      }
    }
    if (e.pointerId !== this.pointerId) return
    const wasMode = this.pointerMode
    const wasLocked = this.pointerLocked
    const mound = this.activeMound
    this.pointerId = null
    this.pointerMode = 'none'
    this.activeMound = null
    this.pointerLocked = false

    if (this.state === 'RUN' && !this.hintOpen && wasMode === 'dig' && mound && !mound.done) {
      if (!wasLocked) {
        // tap: single dig pass (two taps finish a mound)
        mound.progress = Math.min(1, mound.progress + 0.5)
      }
      if (mound.progress >= 1) this.completeMound(mound)
    }
  }

  private completeMound(m: Mound): void {
    if (m.done) return
    m.done = true
    m.progress = 1
    m.scale = 0.26
    m.glow.material.opacity = 0
    this.audio.chime()
    this.audio.crunch()
    vibrate(20)
    this.spawnPoof(m.mesh.position.x, 0.35, m.mesh.position.z, 26)

    if (m.reveals === 'main') {
      this.revealedMain = true
      this.revealList('main')
      if (!this.firstDig) {
        this.firstDig = true
        this.startChildRun(this.mainPts)
      }
    } else if (m.reveals === 'lantern') {
      this.revealedLantern = true
      this.revealList('lantern')
    } else if (m.reveals === 'shortcut') {
      this.revealedShortcut = true
      this.revealList('shortcut')
    }
    this.pushUi()
  }

  private revealList(name: ListName): void {
    const list = this.fpLists[name]
    let n = 0
    for (const fp of list) {
      if (fp.revealAt < 0) {
        fp.revealAt = this.elapsed + 0.1 + n * 0.03
        n++
      }
    }
    this.fpDirty = true
  }

  private applyFootprintMatrices(force = false): void {
    const all: Array<[ListName, FootprintInst[]]> = [
      ['main', this.fpLists.main],
      ['lantern', this.fpLists.lantern],
      ['shortcut', this.fpLists.shortcut],
    ]
    let idx = 0
    let anyActive = false
    for (const [, list] of all) {
      for (const fp of list) {
        let s = 0.0001
        let glow = 0
        if (fp.revealAt >= 0) {
          const p = Math.max(0, Math.min(1, (this.elapsed - fp.revealAt) / 0.45))
          if (p > 0) {
            s = 0.45 + 0.55 * easeOut(p)
            glow = fp.done ? 0.42 : 0.42 + (1 - p) * 1.9
            if (p < 1) anyActive = true
            else fp.done = true
          } else {
            anyActive = true
          }
        }
        this.dummy.position.set(fp.x, 0.055, fp.z)
        this.dummy.rotation.set(0, fp.yaw, 0)
        this.dummy.scale.setScalar(Math.max(0.0001, s))
        this.dummy.updateMatrix()
        this.fpMesh.setMatrixAt(idx, this.dummy.matrix)
        this.tmpColor.setRGB(glow * 1.0, glow * 0.68, glow * 0.36)
        this.fpMesh.setColorAt(idx, this.tmpColor)
        idx++
      }
    }
    // extra unused instances hidden
    while (idx < (this.fpMesh.instanceMatrix.count || 0)) {
      this.dummy.position.set(0, -50, 0)
      this.dummy.scale.set(0.0001, 0.0001, 0.0001)
      this.dummy.updateMatrix()
      this.fpMesh.setMatrixAt(idx, this.dummy.matrix)
      idx++
    }
    this.fpMesh.instanceMatrix.needsUpdate = true
    if (this.fpMesh.instanceColor) this.fpMesh.instanceColor.needsUpdate = true
    if (!force && !anyActive) this.fpDirty = false
  }

  // ---------- particles ----------
  private spawnPoof(x: number, y: number, z: number, count: number): void {
    const col = Math.random
    for (let i = 0; i < count; i++) {
      const idx = this.pHead
      this.pHead = (this.pHead + 1) % this.pCount
      this.pPos[idx * 3] = x + (col() - 0.5) * 0.4
      this.pPos[idx * 3 + 1] = y + col() * 0.2
      this.pPos[idx * 3 + 2] = z + (col() - 0.5) * 0.4
      const a = col() * Math.PI * 2
      const sp = 0.6 + col() * 1.4
      this.pVel[idx * 3] = Math.cos(a) * sp
      this.pVel[idx * 3 + 1] = 1.2 + col() * 1.6
      this.pVel[idx * 3 + 2] = Math.sin(a) * sp
      this.pMaxLife[idx] = 0.55 + col() * 0.35
      this.pLife[idx] = this.pMaxLife[idx]
    }
  }

  private updateParticles(dt: number): void {
    let active = false
    for (let i = 0; i < this.pCount; i++) {
      if (this.pLife[i] > 0) {
        active = true
        this.pLife[i] -= dt
        if (this.pLife[i] <= 0) {
          this.pPos[i * 3 + 1] = -100
          continue
        }
        this.pVel[i * 3 + 1] -= 3.4 * dt
        this.pPos[i * 3] += this.pVel[i * 3] * dt
        this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt
        this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt
        if (this.pPos[i * 3 + 1] < 0.05) {
          this.pPos[i * 3 + 1] = 0.05
          this.pVel[i * 3 + 1] = 0
          this.pVel[i * 3] *= 0.8
          this.pVel[i * 3 + 2] *= 0.8
        }
      }
    }
    if (active) this.pGeo.attributes.position.needsUpdate = true
  }

  // ---------- run flow ----------
  private startRun(): void {
    document.getElementById('game-canvas-wrap')?.classList.remove('desat')
    this.state = 'RUN'
    this.runTime = 0
    this.pos.copy(this.startPos)
    this.pos.y = this.world.terrainY(this.pos.x, this.pos.z)
    this.groundY = this.pos.y
    this.groundYSm = this.pos.y
    this.vy = 0
    this.airborne = false
    this.snowSink = 0
    this.pendingDig = null
    this.keys.clear()
    this.inputMode = 'mouse'
    this.target = null
    this.facing = Math.PI
    this.nimu.group.position.copy(this.pos)
    this.nimu.group.rotation.set(0, Math.PI, 0)
    this.nimu.group.visible = true
    this.failCount = 0
    this.hintOpen = false
    this.failing = false
    this.splitSeen = false
    this.endingCard = false
    this.shardCollected = false
    this.shard.group.visible = true
    this.revealedMain = false
    this.revealedLantern = false
    this.revealedShortcut = false
    this.firstDig = false
    this.childRunT = -1
    this.child.group.visible = false
    this.shadowT = -1
    this.shadowMesh.visible = false
    this.constellationT = -1
    for (const s of this.constellation) {
      s.visible = false
      s.material.opacity = 0
    }
    this.wardenEye.visible = false
    this.wardenEyeGlow.material.opacity = 0
    this.world.caveGlow.intensity = 0
    // reset footprints
    for (const k of ['main', 'lantern', 'shortcut'] as ListName[]) {
      for (const fp of this.fpLists[k]) {
        fp.revealAt = -1
        fp.done = false
      }
    }
    this.fpDirty = true
    // reset mounds
    for (const m of this.mounds) {
      m.done = false
      m.progress = 0
      m.scale = 1
      m.mesh.visible = true
      m.glow.material.opacity = 0.4
    }
    for (const h of this.hazards) {
      h.mesh.visible = true
    }
    this.lastSafe.copy(this.startPos)
    this.pushUi()
  }

  private startChildRun(pts: THREE.Vector3[]): void {
    this.childRunPts = pts
    this.childRunT = 0
    this.child.group.visible = true
  }

  private startFail(): void {
    if (this.failing) return
    this.failing = true
    this.failT = 0
    this.failCount++
    this.target = null
    this.audio.fail()
    vibrate(30)
    this.camShake = 0.22
    this.spawnPoof(this.pos.x, 0.4, this.pos.z, 20)
    this.pushUi()
  }

  private retryFromFail(): void {
    this.hintOpen = false
    this.failing = false
    this.failT = 0
    this.pos.copy(this.lastSafe)
    this.nimu.group.position.copy(this.pos)
    this.nimu.group.rotation.set(0, this.facing, 0)
    this.nimu.group.scale.setScalar(1)
    this.target = null
    this.shuffleHazards()
    this.pushUi()
  }

  private startMemory(): void {
    this.target = null
    this.state = 'MEMORY'
    this.memoryIndex = Math.min(2, this.memories.length)
    this.memoryQuote = MEMORY_LINES[this.memoryIndex]
    this.memoryT = 0
    this.memoryActive = true
    this.audio.memorySwell()
    // silhouette replays along the main path
    this.childRunPts = this.mainPts
    this.childRunT = 0
    this.child.group.visible = true
    this.pushUi()
  }

  private finishMemory(): void {
    if (!this.memoryActive) return
    this.memoryActive = false
    document.getElementById('game-canvas-wrap')?.classList.remove('desat')
    if (!this.memories.includes(this.memoryIndex)) this.memories.push(this.memoryIndex)
    lsSet(LS_MEM, this.memories)
    if (!this.seen.includes(this.memoryIndex)) {
      this.seen.push(this.memoryIndex)
      lsSet(LS_SEEN, this.seen)
    }
    this.child.group.visible = false
    this.childRunT = -1
    if (this.memories.length >= 3) {
      this.startEnding()
    } else {
      this.finishRun()
    }
  }

  private startEnding(): void {
    this.state = 'ENDING'
    this.endingT = 0
    this.constellationT = 0
    this.wardenEye.visible = true
    this.audio.endingSwell()
    // scatter constellation sprites over the valley
    for (let i = 0; i < this.constellation.length; i++) {
      const s = this.constellation[i]
      const a = i * 0.21
      const rad = 1.4 + (i / this.constellation.length) * 12
      const x = Math.cos(a) * rad * 0.9
      const z = -6 - (i / this.constellation.length) * 36 + Math.sin(a) * rad * 0.35
      s.position.set(x, 0.5 + Math.sin(a * 2) * 0.8, z)
      s.scale.setScalar(0.001)
      s.material.opacity = 0
      s.visible = false
    }
    this.pushUi()
  }

  private finishRun(): void {
    this.state = 'RESULTS'
    this.memoryActive = false
    const pbKey = `wtsk:pb:${this.variant.id}`
    const prev = lsGet<number | null>(pbKey, null)
    let delta: number | null = null
    let best = prev
    if (prev === null || this.runTime < prev) {
      delta = prev === null ? null : this.runTime - prev
      best = this.runTime
      lsSet(pbKey, best)
    } else {
      delta = this.runTime - prev
    }
    const lb = submitRun(this.dayIndex, this.variant.id, this.runTime)
    this.pushUi({
      state: 'RESULTS',
      time: this.runTime,
      best,
      pbDelta: delta,
      board: lb.rows,
      boardRank: lb.rank,
    })
  }

  // ---------- main loop ----------
  private loop(): void {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    const rawDt = this.clock.getDelta()
    const dt = Math.min(rawDt, 0.05)
    this.elapsed += dt

    if (this.hitstop > 0) {
      this.hitstop -= dt
      this.updateGuide(dt)
      this.renderer.render(this.scene, this.camera)
      return
    }

    this.updateGuide(dt)

    if (this.state === 'RUN') {
      if (this.failing) this.updateFail(dt)
      else if (!this.hintOpen) this.updateRun(dt)
    } else if (this.state === 'MEMORY') {
      this.updateMemory(dt)
      this.updateChildRun(dt)
    } else if (this.state === 'ENDING') {
      this.updateEnding(dt)
    } else if (this.state === 'TITLE') {
      this.titleT += dt
      this.updateTitleAttract()
    }
    if (this.state === 'RUN') this.updateChildRun(dt)

    // footprints
    if (this.state !== 'TITLE' || true) {
      if (this.fpDirty) this.applyFootprintMatrices()
    }

    // mounds easing & pulse
    for (const m of this.mounds) {
      const targetScale = 1 - 0.68 * m.progress
      m.scale += (targetScale - m.scale) * Math.min(1, dt * 9)
      if (m.pulse && !m.done) {
        const pulse = 1 + Math.sin(this.elapsed * 3.2) * 0.045
        m.mesh.scale.set(m.scale * pulse, 0.55 * m.scale * pulse, m.scale * pulse)
        m.glow.material.opacity = 0.48 + Math.sin(this.elapsed * 3.2) * 0.24
        m.glow.scale.setScalar(1.9 + Math.sin(this.elapsed * 3.2) * 0.35)
        ;(m.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + Math.sin(this.elapsed * 3.2) * 0.22
      } else {
        m.mesh.scale.set(m.scale, 0.55 * m.scale, m.scale)
        if (!m.done) {
          m.glow.material.opacity = 0.22 + Math.sin(this.elapsed * 2.4 + m.index) * 0.08
        }
      }
    }

    // warden shadow sweep
    if (this.shadowT >= 0) {
      this.shadowT += dt
      const p = this.shadowT / 1.9
      if (p <= 1) {
        const x = -34 + p * 68
        this.shadowMesh.position.x = x
        const fade = Math.sin(Math.PI * p)
        ;(this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.72 * fade
        this.tealFlash.material.opacity = 0.55 * Math.max(0, 1 - p * 1.3)
        this.tealFlash.scale.setScalar(2 + p * 24)
      } else {
        this.shadowMesh.visible = false
        this.shadowT = -1
        this.tealFlash.material.opacity = 0
      }
    }

    this.updateParticles(dt)
    this.world.update(dt, this.elapsed, this.variant.whiteout, this.variant.lanternScale)

    this.shard.update(this.elapsed)
    if (!this.nimu.group.visible) {
      /* noop */
    }
    const digging = this.state === 'RUN' && this.pointerMode === 'dig' && this.activeMound ? 1 : 0
    this.nimu.update(dt, this.speed01, this.turnRate, this.elapsed, this.failing || this.state !== 'RUN', digging)
    this.updateCamera(dt)
    this.updateMood(dt)
    this.renderer.render(this.scene, this.camera)
  }

  /** Dynamic audio mix: music intensity follows progress, danger follows nearby hazards. */
  private updateMood(dt: number): void {
    let intensity = 0.12
    if (this.state === 'RUN') {
      // progress down the valley: 0 at start (z=8) to 1 at the cabin (z=-40.5)
      const prog = Math.max(0, Math.min(1, (8 - this.pos.z) / 48.5))
      intensity = 0.15 + prog * 0.55 + this.memories.length * 0.12
      if (this.splitSeen) intensity += 0.1
    } else if (this.state === 'MEMORY') {
      intensity = 0.85
    } else if (this.state === 'ENDING') {
      intensity = 1
    }
    // danger: nearest visible hazard within 4.5 units
    let danger = 0
    if (this.state === 'RUN' && !this.failing) {
      let best = 4.5
      for (const h of this.hazards) {
        if (!h.mesh.visible) continue
        const d = Math.hypot(h.x - this.pos.x, h.z - this.pos.z) - h.r
        if (d < best) best = Math.max(0, d)
      }
      danger = Math.max(0, 1 - best / 4.5)
    }
    this.audio.setMood(intensity, this.variant.whiteout, danger)
    // dynamic FOV: slightly wider when running fast, tight in memory
    const targetFov = this.state === 'MEMORY' ? 42 : this.state === 'ENDING' ? 50 : 48 + this.speed01 * 4
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 2.5)
      this.camera.updateProjectionMatrix()
    }
  }

  // Idle on title >4s: a domino of footprints ignites down the hidden path and loops.
  private updateTitleAttract(): void {
    const ATTRACT_DELAY = 4
    const CYCLE = 5.4
    if (this.titleT <= ATTRACT_DELAY) return
    const t = (this.titleT - ATTRACT_DELAY) % CYCLE
    const main = this.fpLists.main
    const n = Math.min(18, main.length)
    const life = 3.2
    for (let i = 0; i < main.length; i++) {
      const fp = main[i]
      if (i < n) {
        const start = i * 0.1
        if (t >= start && t < start + life) {
          fp.revealAt = this.elapsed - (t - start)
          fp.done = false
        } else {
          fp.revealAt = -1
          fp.done = false
        }
      } else {
        fp.revealAt = -1
        fp.done = false
      }
    }
    this.fpDirty = true
  }

  private updateCamera(dt: number): void {
    // debug face cam overrides everything (screenshot tooling only)
    if (this.debugCam) {
      this.camera.position.copy(this.debugCam.pos)
      this.camera.lookAt(this.debugCam.target)
      return
    }
    // shake
    let shx = 0
    let shy = 0
    if (this.camShake > 0) {
      this.camShake -= dt
      const k = Math.max(0, this.camShake) * 0.6
      shx = (Math.random() - 0.5) * k
      shy = (Math.random() - 0.5) * k
    }
    // smooth orbit / zoom params
    const pk = 1 - Math.pow(1 - 0.12, dt * 60)
    this.camYaw += (this.camYawT - this.camYaw) * pk
    this.camPitch += (this.camPitchT - this.camPitch) * pk
    this.camZoom += (this.camZoomT - this.camZoom) * pk
    if (this.orbitHoldT > 0) this.orbitHoldT -= dt

    if (this.state === 'TITLE') {
      // hero portrait: camera in front of Nimu, warm and close
      // Pulled back and looking above her head so Nimu sits BELOW the title and
      // tagline column instead of covering it (was 140x33px overlap at 1024x640).
      const desired = this.tmpV.set(0.72 + Math.sin(this.elapsed * 0.25) * 0.4, 1.62 + Math.sin(this.elapsed * 0.4) * 0.05, 13.4)
      this.camera.position.lerp(desired, Math.min(1, dt * 2))
      this.camTarget.lerp(this.tmpV.set(0, 1.06, 8), Math.min(1, dt * 3))
      this.camera.lookAt(this.camTarget)
      return
    }
    if (this.state === 'ENDING') {
      const pull = Math.min(1, this.endingT / 3.2)
      const desired = this.tmpV.set(0, 11 + pull * 5, 11 + pull * 8)
      this.camera.position.lerp(desired, Math.min(1, dt * 1.6))
      this.camTarget.lerp(this.tmpV.set(-1.5, 1.2, -36), Math.min(1, dt * 1.4))
      this.camera.lookAt(this.camTarget)
      return
    }
    // GTA-style third-person chase camera:
    // orbit around Nimu, slight over-the-shoulder offset, soft auto-align behind heading.
    if (this.moving && this.orbitHoldT <= 0) {
      const yawBehind = Math.atan2(-Math.sin(this.facing), -Math.cos(this.facing))
      let dYaw = yawBehind - this.camYawT
      while (dYaw > Math.PI) dYaw -= Math.PI * 2
      while (dYaw < -Math.PI) dYaw += Math.PI * 2
      this.camYawT += dYaw * Math.min(1, dt * 1.1)
    }
    const dist = 5.0 * this.camZoom
    const pitch = this.camPitch - 0.16
    const cp = Math.cos(pitch)
    const sp = Math.sin(pitch)
    const orbitX = Math.sin(this.camYaw) * cp * dist
    const orbitZ = Math.cos(this.camYaw) * cp * dist
    const orbitY = 1.9 * this.camZoom + sp * dist
    // shoulder offset perpendicular to view direction (subtle cinematic framing)
    const side = 0.42 * this.camZoom
    const shX = Math.cos(this.camYaw) * side
    const shZ = -Math.sin(this.camYaw) * side
    const camFloor = this.world.terrainY(this.pos.x + orbitX + shX, this.pos.z + orbitZ + shZ) + 0.95
    const desired = this.tmpV.set(this.pos.x + orbitX + shX, Math.max(camFloor, this.pos.y + orbitY), this.pos.z + orbitZ + shZ)

    const fx = Math.sin(this.facing)
    const fz = Math.cos(this.facing)
    const lookAhead = 1.15
    const k = 1 - Math.pow(1 - 0.1, dt * 60)
    this.camera.position.x += (desired.x - this.camera.position.x) * k
    this.camera.position.y += (desired.y - this.camera.position.y) * k
    this.camera.position.z += (desired.z - this.camera.position.z) * k
    const tx = this.pos.x + fx * lookAhead * this.speed01
    const tz = this.pos.z + fz * lookAhead * this.speed01
    this.camTarget.x += (tx - this.camTarget.x) * k
    this.camTarget.y += (0.92 - this.camTarget.y) * k
    this.camTarget.z += (tz - this.camTarget.z) * k
    this.camera.position.x += shx
    this.camera.position.y += shy
    this.camera.lookAt(this.camTarget.x + shx, this.camTarget.y + shy, this.camTarget.z)
  }

  private updateRun(dt: number): void {
    this.runTime += dt
    this.updateGuide(dt)

    // hold-to-dig assist
    if (this.pointerId !== null && this.pointerMode === 'dig' && this.activeMound && this.pointerLocked && !this.activeMound.done) {
      const m = this.activeMound
      m.progress = Math.min(1, m.progress + dt * 0.3)
      if (m.progress >= 1) this.completeMound(m)
    }

    // movement
    const speedBase = 4.5
    let speedFactor = 1
    const nearLantern = distToPath(this.pos.x, this.pos.z, this.lanternPts) < 1.9
    const nearMain = distToPath(this.pos.x, this.pos.z, this.mainPts) < 1.6
    const nearShortcut = distToPath(this.pos.x, this.pos.z, this.shortcutPts) < 1.6
    let nearRevealed = false
    for (const k of ['main', 'lantern', 'shortcut'] as ListName[]) {
      for (const fp of this.fpLists[k]) {
        if (fp.revealAt >= 0) {
          const dx = fp.x - this.pos.x
          const dz = fp.z - this.pos.z
          if (dx * dx + dz * dz < 1.7) {
            nearRevealed = true
            break
          }
        }
      }
      if (nearRevealed) break
    }
    if (nearLantern) speedFactor = 1
    else if (nearRevealed) speedFactor = 1
    else if (nearMain && this.revealedMain) speedFactor = 1
    else if (nearShortcut && this.revealedShortcut) speedFactor = 1
    else speedFactor = 0.4

    let moving = false
    if (this.target) {
      const dx = this.target.x - this.pos.x
      const dz = this.target.z - this.pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < 0.08) {
        this.target = null
      } else {
        moving = true
        const sp = speedBase * speedFactor * (dist < 0.35 ? dist / 0.35 : 1)
        const step = Math.min(dist, sp * dt)
        this.pos.x += (dx / dist) * step
        this.pos.z += (dz / dist) * step
        const desiredYaw = Math.atan2(dx, dz)
        let diff = desiredYaw - this.facing
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        const maxTurn = (240 * Math.PI) / 180 * dt
        const turn = Math.max(-maxTurn, Math.min(maxTurn, diff))
        this.facing += turn
        this.turnRate += (turn / Math.max(dt, 0.0001) - this.turnRate) * Math.min(1, dt * 8)
        this.footstepT -= dt * (sp / 4.5)
        if (this.footstepT <= 0) {
          this.footstepT = 0.34
          this.audio.step()
        }
      }
    }
    // ---------- keyboard steering (WASD / arrows), camera-relative ----------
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
    this.nimu.group.rotation.x += (leanTarget - this.nimu.group.rotation.x) * Math.min(1, dt * 6)

    // safe spot checkpoint on lit paths
    this.safeSaveT -= dt
    if (this.safeSaveT <= 0 && (nearLantern || nearMain)) {
      this.safeSaveT = 0.4
      this.lastSafe.set(this.pos.x, this.world.terrainY(this.pos.x, this.pos.z), this.pos.z)
    }

    // mound pulse marker
    // split -> warden shadow
    if (!this.splitSeen && this.pos.z < this.splitPos.y + 0.9) {
      this.splitSeen = true
      this.shadowT = 0
      this.shadowMesh.visible = true
      this.audio.thump()
      this.camShake = 0.28
      vibrate(20)
    }

    // shard pickup
    if (!this.shardCollected && this.shard.group.visible) {
      const dx = this.shard.group.position.x - this.pos.x
      const dz = this.shard.group.position.z - this.pos.z
      if (dx * dx + dz * dz < 1.1) {
        this.shardCollected = true
        this.shard.group.visible = false
        this.hitstop = 0.06
        this.audio.shard()
        this.spawnPoof(this.pos.x, 0.8, this.pos.z, 14)
        this.pushUi()
      }
    }

    // hazard check
    if (!this.failing) {
      for (const h of this.hazards) {
        if (!h.mesh.visible) continue
        const dx = h.x - this.pos.x
        const dz = h.z - this.pos.z
        if (dx * dx + dz * dz < h.r * h.r) {
          this.startFail()
          break
        }
      }
    }

    // cabin reach
    const cdx = this.cabinPos.x - this.pos.x
    const cdz = this.cabinPos.y + 1.0 - this.pos.z
    if (cdx * cdx + cdz * cdz < 1.5 && !this.failing) {
      this.startMemory()
    }
  }

  private updateFail(dt: number): void {
    this.failT += dt
    this.nimu.tumble(this.failT)
    if (this.failT >= 0.4 && !this.hintOpen) {
      this.hintOpen = true
      this.pushUi()
    }
  }

  private updateMemory(dt: number): void {
    this.memoryT += dt
    const el = document.getElementById('game-canvas-wrap')
    if (el) el.classList.add('desat')
    if (this.memoryT > 4.4) this.finishMemory()
  }

  private updateChildRun(dt: number): void {
    if (this.childRunT < 0) {
      this.child.update(this.elapsed, false)
      return
    }
    this.childRunT += dt
    const pts = this.childRunPts
    const total = 2.5
    const p = this.childRunT / total
    if (p >= 1) {
      if (this.state === 'RUN') {
        this.childRunT = -1
        this.child.update(this.elapsed, false)
      } else {
        // looping during memory
        this.childRunT = 0
      }
      return
    }
    const idx = Math.min(pts.length - 1, Math.floor(p * (pts.length - 1)))
    const a = pts[idx]
    const b = pts[Math.min(pts.length - 1, idx + 1)]
    this.child.group.position.set(a.x, 0, a.z)
    this.child.group.rotation.y = Math.atan2(b.x - a.x, b.z - a.z)
    this.child.update(this.elapsed, true)
  }

  private updateEnding(dt: number): void {
    this.endingT += dt
    this.constellationT = this.endingT
    const p = Math.min(1, this.endingT / 2.4)
    for (let i = 0; i < this.constellation.length; i++) {
      const s = this.constellation[i]
      const delay = (i / this.constellation.length) * 0.9
      const lp = Math.max(0, Math.min(1, (p - delay) / 0.5))
      s.visible = lp > 0
      if (lp > 0) {
        s.scale.setScalar(easeOut(lp) * (0.5 + Math.sin(this.elapsed * 3 + i) * 0.12))
        s.material.opacity = lp * (0.65 + Math.sin(this.elapsed * 2 + i) * 0.25)
      }
    }
    const eyeP = Math.max(0, Math.min(1, (this.endingT - 0.8) / 1.2))
    this.wardenEyeGlow.material.opacity = eyeP * 0.9
    this.wardenEyeGlow.scale.setScalar(3 + eyeP * 4)
    this.world.caveGlow.intensity = eyeP * 14
    if (this.endingT > 3.6) {
      this.endingCard = true
      for (const s of this.constellation) {
        s.visible = false
      }
      this.wardenEye.visible = false
      this.wardenEyeGlow.material.opacity = 0
      this.world.caveGlow.intensity = 0
      this.finishRun()
    }
  }

  // ---------- public ----------
  /** Debug only: park the camera in front of Nimu's face (yawOffset 0 = head-on). */
  debugFaceCamera(yawOffset = 0, dist = 1.15): void {
    // model front is local +Z, so world-facing dir is (sin f, cos f).
    // The camera must sit AHEAD of her (+dir) to see the face.
    const yaw = this.facing + yawOffset
    this.debugCam = {
      pos: new THREE.Vector3(this.pos.x + Math.sin(yaw) * dist, 0.98, this.pos.z + Math.cos(yaw) * dist),
      target: new THREE.Vector3(this.pos.x, 0.86, this.pos.z),
    }
  }

  screenOf(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera)
    const rect = this.renderer.domElement.getBoundingClientRect()
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }

  retryRun(): void {
    this.startRun()
  }

  toTitle(): void {
    document.getElementById('game-canvas-wrap')?.classList.remove('desat')
    this.state = 'TITLE'
    this.titleT = 0
    this.pos.copy(this.startPos)
    this.pos.y = this.world.terrainY(this.pos.x, this.pos.z)
    this.groundY = this.pos.y
    this.groundYSm = this.pos.y
    this.vy = 0
    this.airborne = false
    this.snowSink = 0
    this.pendingDig = null
    this.keys.clear()
    this.inputMode = 'mouse'
    this.nimu.group.position.copy(this.pos)
    this.nimu.group.visible = true
    this.nimu.group.rotation.set(0, 0, 0)
    this.camYaw = 0
    this.camYawT = 0
    this.camPitch = 0
    this.camPitchT = 0
    this.camZoom = 1
    this.camZoomT = 1
    this.nimu.group.scale.setScalar(1)
    this.target = null
    for (const m of this.mounds) {
      m.done = false
      m.progress = 0
      m.scale = 1
      m.mesh.visible = true
      m.glow.material.opacity = 0.4
    }
    for (const k of ['main', 'lantern', 'shortcut'] as ListName[]) {
      for (const fp of this.fpLists[k]) {
        fp.revealAt = -1
        fp.done = false
      }
    }
    this.fpDirty = true
    this.child.group.visible = false
    this.shard.group.visible = true
    this.shardCollected = false
    this.pushUi()
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    const el = this.renderer.domElement
    el.removeEventListener('pointerdown', this.onPointerDown)
    el.removeEventListener('pointermove', this.onPointerMove)
    el.removeEventListener('pointerup', this.onPointerUp)
    el.removeEventListener('pointercancel', this.onPointerUp)
    el.removeEventListener('webglcontextlost', this.onContextLost)
    el.removeEventListener('wheel', this.onWheel)
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    this.resizeObserver?.disconnect()
    this.nimu.dispose()
    this.audio.dispose()
    this.renderer.dispose()
    if (el.parentElement === this.container) this.container.removeChild(el)
  }
}
