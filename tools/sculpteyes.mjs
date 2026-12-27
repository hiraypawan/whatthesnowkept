import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2800)

// hide procedural eyes + blush so we see ONLY what the sculpt itself provides
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye || n.userData?.isBlush) n.visible = false
  })
})
await page.waitForTimeout(400)

const b64 = (await page.screenshot()).toString('base64')

const out = await page.evaluate(
  async ([b64]) => {
    const g = window.__WTSK__
    const THREE = g.THREE
    const img = new Image()
    img.src = 'data:image/png;base64,' + b64
    await img.decode()
    const W = window.innerWidth
    const H = window.innerHeight
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    const cx = cv.getContext('2d')
    cx.drawImage(img, 0, 0, W, H)
    const d = cx.getImageData(0, 0, W, H).data

    const p = g.nimu.group.position
    const head = g.screenOf(p.x, p.y + 0.92, p.z)
    const x0 = Math.max(0, Math.round(head.x) - 95)
    const y0 = Math.max(0, Math.round(head.y) - 75)
    const w = Math.min(W - x0, 190)
    const h = Math.min(H - y0, 150)

    // collect dark pixels -> raycast onto the sculpt -> model-space points
    const meshes = []
    g.nimu.group.traverse((o) => {
      if (o.isMesh && /nimu_fur|nimu_face/.test(o.name)) meshes.push(o)
    })
    const inv = new THREE.Matrix4().copy(g.nimu.group.matrixWorld).invert()
    const local = []
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const px = x0 + x
        const py = y0 + y
        const i = (py * W + px) * 4
        if (d[i] + d[i + 1] + d[i + 2] >= 120) continue
        ndc.set((px / W) * 2 - 1, -(py / H) * 2 + 1)
        ray.setFromCamera(ndc, g.camera)
        const hits = ray.intersectObjects(meshes, false)
        if (!hits.length) continue
        const lp = hits[0].point.clone().applyMatrix4(inv)
        local.push({ sx: px, sy: py, x: +lp.x.toFixed(4), y: +lp.y.toFixed(4), z: +lp.z.toFixed(4), o: hits[0].object.name })
      }
    }

    // split into left / right by sign of x
    const L = local.filter((q) => q.x < 0)
    const R = local.filter((q) => q.x >= 0)
    const stat = (arr) => {
      if (!arr.length) return null
      const xs = arr.map((q) => q.x)
      const ys = arr.map((q) => q.y)
      const zs = arr.map((q) => q.z)
      const sxs = arr.map((q) => q.sx)
      const sys = arr.map((q) => q.sy)
      const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length
      return {
        n: arr.length,
        x: +avg(xs).toFixed(4), y: +avg(ys).toFixed(4), z: +avg(zs).toFixed(4),
        xMin: +Math.min(...xs).toFixed(4), xMax: +Math.max(...xs).toFixed(4),
        yMin: +Math.min(...ys).toFixed(4), yMax: +Math.max(...ys).toFixed(4),
        zMax: +Math.max(...zs).toFixed(4),
        sx: Math.round(avg(sxs)), sy: Math.round(avg(sys)),
        sxSpan: Math.round(Math.max(...sxs) - Math.min(...sxs)),
        sySpan: Math.round(Math.max(...sys) - Math.min(...sys)),
        owners: [...new Set(arr.map((q) => q.o))],
      }
    }
    return { total: local.length, head: { hx: Math.round(head.x), hy: Math.round(head.y) }, L: stat(L), R: stat(R) }
  },
  [b64],
)

console.log('dark sculpt pixels raycast:', out.total)
console.log('head screen center:', JSON.stringify(out.head))
console.log('LEFT  socket:', JSON.stringify(out.L))
console.log('RIGHT socket:', JSON.stringify(out.R))

await browser.close()