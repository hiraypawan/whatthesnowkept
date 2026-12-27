import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3500)
await page.mouse.click(400, 300)
await page.waitForTimeout(1500)

const out = await page.evaluate(async () => {
  const g = window.__WTSK__
  if (!g) return { ok: false, why: 'no __WTSK__' }
  // reach the live scene through the debug hook's own objects
  const anyG = g
  const scene = anyG.scene || anyG._scene
  const camera = anyG.camera || anyG._camera
  if (!scene || !camera) return { ok: false, why: 'scene/camera not exposed', keys: Object.keys(anyG) }

  const THREE = anyG.THREE
  const needles = []
  scene.traverse((o) => {
    if (o.userData && (o.userData.isSclera || o.userData.isPupil)) needles.push(o)
  })
  if (!needles.length) return { ok: false, why: 'no eye meshes tagged' }

  g.debugFaceCamera(0, 0.5)
  await new Promise((r) => setTimeout(r, 300))

  const ray = new THREE.Raycaster()
  ray.camera = camera // sprites require this or Sprite.raycast throws
  const rows = []
  for (const m of needles) {
    const wp = new THREE.Vector3()
    m.getWorldPosition(wp)
    const dir = wp.clone().sub(camera.position).normalize()
    ray.set(camera.position, dir)
    const hits = ray.intersectObjects(scene.children, true).filter((h) => h.object.visible)
    const first = hits[0]
    rows.push({
      kind: m.userData.isSclera ? 'sclera' : 'pupil',
      world: [+wp.x.toFixed(3), +wp.y.toFixed(3), +wp.z.toFixed(3)],
      dist: +wp.distanceTo(camera.position).toFixed(3),
      firstHit: first ? (first.object === m ? 'ITSELF (visible)' : 'OCCLUDED by ' + (first.object.name || first.object.type)) : 'none',
      firstDist: first ? +first.distance.toFixed(3) : null,
    })
  }
  return { ok: true, rows }
})

console.log(JSON.stringify({ out, errors }, null, 2))
await browser.close()