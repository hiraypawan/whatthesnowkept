import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 800, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3600)
await page.mouse.click(400, 300)
await page.waitForTimeout(1500)

const out = await page.evaluate(async () => {
  const g = window.__WTSK__
  const THREE = g.THREE
  const scene = g.scene
  const camera = g.camera

  let nimuRoot = null
  let fur = null
  let face = null
  const eyes = []
  scene.traverse((o) => {
    if (o.name === 'nimu_fur') fur = o
    if (o.name === 'nimu_face') face = o
    if (o.userData?.isSclera) eyes.push(o)
  })
  if (fur) { let p = fur; while (p.parent && p.parent !== scene) p = p.parent; nimuRoot = p }

  const fmt = (o) => o ? {
    name: o.name || o.type,
    pos: o.position.toArray().map((v) => +v.toFixed(3)),
    rot: [o.rotation.x, o.rotation.y, o.rotation.z].map((v) => +v.toFixed(3)),
    scale: o.scale.toArray().map((v) => +v.toFixed(3)),
  } : null

  const before = {
    playerPos: [g.pos?.x, g.pos?.y, g.pos?.z].map((v) => v === undefined ? v : +v.toFixed(3)),
    facing: +(g.facing ?? NaN).toFixed(3),
    nimuRoot: fmt(nimuRoot),
    fur: fmt(fur),
    face: fmt(face),
    eyeLocal: eyes.map((e) => e.position.toArray().map((v) => +v.toFixed(3))),
    eyeWorld: eyes.map((e) => e.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3))),
  }

  // where is she facing? forward = (sin(facing), 0, cos(facing)) for rotation.y = facing
  const fwd = new THREE.Vector3(Math.sin(g.facing || 0), 0, Math.cos(g.facing || 0))
  // face centroid in world
  let faceWorld = null
  if (face) {
    const bb = new THREE.Box3().setFromObject(face)
    faceWorld = bb.getCenter(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3))
    before.faceBox = { min: bb.min.toArray().map((v) => +v.toFixed(3)), max: bb.max.toArray().map((v) => +v.toFixed(3)) }
  }

  g.debugFaceCamera(0, 0.55)
  await new Promise((r) => setTimeout(r, 300))

  const camAfter = camera.position.toArray().map((v) => +v.toFixed(3))
  const worldDir = camera.getWorldDirection(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3))

  return { before, fwd: fwd.toArray().map((v) => +v.toFixed(3)), faceWorld, camAfter, worldDir }
})
console.log(JSON.stringify({ out, errors }, null, 2))
await browser.close()