import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 820, height: 820 }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3600)
await page.mouse.click(410, 300)
await page.waitForTimeout(1600)

const geo = await page.evaluate(async () => {
  const g = window.__WTSK__
  const THREE = g.THREE
  const scene = g.scene
  const camera = g.camera
  const scleras = []
  const pupils = []
  scene.traverse((o) => {
    if (o.userData?.isSclera) scleras.push(o)
    if (o.userData?.isPupil) pupils.push(o)
  })
  if (!scleras.length) return { ok: false, why: 'no sclera meshes in scene' }

  g.debugFaceCamera(0, 0.5)
  await new Promise((r) => setTimeout(r, 320))

  // world-space eye radii and separation
  const info = scleras.map((m) => {
    const p = m.getWorldPosition(new THREE.Vector3())
    const bb = new THREE.Box3().setFromObject(m)
    const size = bb.getSize(new THREE.Vector3())
    return { p: p.toArray().map((v) => +v.toFixed(3)), w: +size.x.toFixed(3), h: +size.y.toFixed(3) }
  })

  // visibility from the front
  const ray = new THREE.Raycaster()
  ray.camera = camera
  const vis = scleras.map((m) => {
    const p = m.getWorldPosition(new THREE.Vector3())
    ray.set(camera.position, p.clone().sub(camera.position).normalize())
    const hit = ray.intersectObjects(scene.children, true).filter((h) => h.object.visible)[0]
    return hit && hit.object === m ? 'VISIBLE' : 'occluded:' + (hit ? hit.object.name || hit.object.type : 'none')
  })

  return {
    ok: true,
    count: scleras.length,
    pupils: pupils.length,
    eyeWidth: info.map((i) => i.w),
    eyeHeight: info.map((i) => i.h),
    separation: +Math.abs(info[0].p[0] - info[1].p[0]).toFixed(3),
    eyePos: info.map((i) => i.p),
    vis,
    camPos: camera.position.toArray().map((v) => +v.toFixed(2)),
  }
})

// ---- pixel proof: screenshot the face, decode in-page, find the clusters ----
const shot = await page.screenshot({ type: 'png' })
const b64 = shot.toString('base64')
const px = await page.evaluate(async (data) => {
  const img = new Image()
  img.src = 'data:image/png;base64,' + data
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const d = ctx.getImageData(0, 0, c.width, c.height).data
  let white = 0, dark = 0, pink = 0, total = 0
  // cluster bounds for dark pixels (pupils)
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
  const darkCols = new Map()
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]
    total++
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    if (mx > 225 && mn > 210) white++
    if (mx < 45) {
      dark++
      const px = (i / 4) % c.width
      const py = Math.floor(i / 4 / c.width)
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (py < minY) minY = py
      if (py > maxY) maxY = py
      darkCols.set(px, (darkCols.get(px) || 0) + 1)
    }
    if (r > 120 && r - g > 22 && r - b > 8 && b > 70) pink++
  }
  // count distinct dark column groups = pupil count
  const cols = [...darkCols.entries()].filter(([, n]) => n > 3).map(([x]) => x).sort((a, b) => a - b)
  let groups = 0
  for (let i = 0; i < cols.length; i++) if (i === 0 || cols[i] - cols[i - 1] > 6) groups++
  return {
    size: [c.width, c.height],
    whitePct: +((white / total) * 100).toFixed(3),
    darkPct: +((dark / total) * 100).toFixed(3),
    pinkPct: +((pink / total) * 100).toFixed(3),
    darkGroups: groups,
    darkBox: dark ? [minX, minY, maxX, maxY] : null,
  }
}, b64)

console.log(JSON.stringify({ geo, px, errors }, null, 2))
await page.screenshot({ path: '.freepi/screenshots/eyes-fixed.png' })
await browser.close()