import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2800)

// hide the procedural face parts so only the SCULPT is visible
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye || n.userData?.isBlush) n.visible = false
  })
})
await page.waitForTimeout(450)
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
    const x0 = Math.max(0, Math.round(head.x) - 110)
    const y0 = Math.max(0, Math.round(head.y) - 90)
    const w = Math.min(W - x0, 220)
    const h = Math.min(H - y0, 180)

    const meshes = []
    g.nimu.group.traverse((o) => {
      if (o.isMesh && /nimu_fur|nimu_face/.test(o.name || '')) meshes.push(o)
    })

    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const toLocal = (px, py) => {
      ndc.set((px / W) * 2 - 1, -(py / H) * 2 + 1)
      ray.setFromCamera(ndc, g.camera)
      const hits = ray.intersectObjects(meshes, false)
      if (!hits.length) return null
      const v = g.nimu.group.worldToLocal(hits[0].point.clone())
      return { x: +v.x.toFixed(4), y: +v.y.toFixed(4), z: +v.z.toFixed(4), owner: hits[0].object.name, nx: +hits[0].face.normal.x.toFixed(2), ny: +hits[0].face.normal.y.toFixed(2), nz: +hits[0].face.normal.z.toFixed(2) }
    }

    const dark = (i) => (d[i] + d[i + 1] + d[i + 2]) / 3 < 120
    const lab = new Int32Array(w * h)
    const blobs = []
    let cur = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x
        if (lab[idx]) continue
        const px = x0 + x
        const py = y0 + y
        if (!dark((py * W + px) * 4)) continue
        cur++
        const st = [idx]
        lab[idx] = cur
        const pts = []
        while (st.length) {
          const j = st.pop()
          const jy = (j / w) | 0
          const jx = j - jy * w
          const ax = x0 + jx
          const ay = y0 + jy
          if (!dark((ay * W + ax) * 4)) continue
          pts.push([ax, ay])
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx2 = jx + dx
              const ny2 = jy + dy
              if (nx2 < 0 || ny2 < 0 || nx2 >= w || ny2 >= h) continue
              const nj = ny2 * w + nx2
              if (lab[nj]) continue
              lab[nj] = cur
              st.push(nj)
            }
          }
        }
        if (pts.length < 60 || pts.length > 3000) continue
        const xs = pts.map((q) => q[0])
        const ys = pts.map((q) => q[1])
        const bw = Math.max(...xs) - Math.min(...xs) + 1
        const bh = Math.max(...ys) - Math.min(...ys) + 1
        const ar = bw / bh
        if (ar < 0.45 || ar > 2.2) continue
        const ccx = (Math.min(...xs) + Math.max(...xs)) / 2
        const ccy = (Math.min(...ys) + Math.max(...ys)) / 2
        if (Math.abs(ccx - head.x) > 130) continue
        if (Math.abs(ccy - head.y) > 75) continue
        const mid = toLocal(Math.round(ccx), Math.round(ccy))
        const left = toLocal(Math.min(...xs), Math.round(ccy))
        const right = toLocal(Math.max(...xs), Math.round(ccy))
        const top = toLocal(Math.round(ccx), Math.min(...ys))
        const bot = toLocal(Math.round(ccx), Math.max(...ys))
        blobs.push({ n: pts.length, cx: Math.round(ccx), cy: Math.round(ccy), bw, bh, mid, left, right, top, bot })
      }
    }
    blobs.sort((a, b) => a.cx - b.cx)

    // procedural eye anchors for comparison
    const proc = []
    g.scene.traverse((o) => {
      if (!o.userData?.isEye) return
      const v = new THREE.Vector3()
      o.getWorldPosition(v)
      const l = g.nimu.group.worldToLocal(v.clone())
      proc.push({ x: +l.x.toFixed(4), y: +l.y.toFixed(4), z: +l.z.toFixed(4) })
    })
    return { head: { hx: Math.round(head.x), hy: Math.round(head.y) }, blobs, proc: proc.sort((a, b) => a.x - b.x) }
  },
  [b64],
)

console.log('head screen center', JSON.stringify(out.head))
console.log('\nPROCEDURAL EYE ANCHORS (model space):')
for (const p of out.proc) console.log(' ', JSON.stringify(p))
console.log('\nSCULPT SOCKET CANDIDATES (model space):')
for (const b of out.blobs) {
  console.log(`  screen (${b.cx},${b.cy}) ${b.bw}x${b.bh}px  mid=${JSON.stringify(b.mid)}`)
  console.log(`    L=${JSON.stringify(b.left)} R=${JSON.stringify(b.right)} T=${JSON.stringify(b.top)} B=${JSON.stringify(b.bot)}`)
  if (b.mid && b.left && b.right && b.top && b.bot) {
    const wUnit = Math.abs(b.right.x - b.left.x)
    const hUnit = Math.abs(b.top.y - b.bot.y)
    console.log(`    aperture = ${wUnit.toFixed(4)} x ${hUnit.toFixed(4)} model units (halfwidth ${(wUnit / 2).toFixed(4)})`)
  }
}

await browser.close()