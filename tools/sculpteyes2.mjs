import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2800)

// what the procedural eyes measure, in screen pixels
const eyes = await page.evaluate(() => {
  const g = window.__WTSK__
  const e = g.camera.matrixWorld.elements
  const right = new g.THREE.Vector3(e[0], e[1], e[2]).normalize()
  const out = []
  g.scene.traverse((o) => {
    if (!o.userData?.isSclera) return
    const c = new g.THREE.Vector3()
    o.getWorldPosition(c)
    const ws = new g.THREE.Vector3()
    o.getWorldScale(ws)
    const r = (o.geometry.boundingSphere?.radius ?? 0.04) * Math.max(ws.x, ws.y)
    const a = g.screenOf(c.x, c.y, c.z)
    const b = g.screenOf(c.x + right.x * r, c.y + right.y * r, c.z + right.z * r)
    const pr = Math.hypot(b.x - a.x, b.y - a.y)
    out.push({ cx: Math.round(a.x), cy: Math.round(a.y), rPx: +pr.toFixed(1), world: [+c.x.toFixed(3), +c.y.toFixed(3), +c.z.toFixed(3)] })
  })
  return out.sort((p, q) => p.cx - q.cx)
})

console.log('PROCEDURAL EYES (screen px):')
for (const e of eyes) console.log(`  center=(${e.cx},${e.cy}) radius=${e.rPx}px  world=${JSON.stringify(e.world)}`)
if (eyes.length === 2) console.log(`  separation = ${eyes[1].cx - eyes[0].cx}px`)

// hide procedural eyes+blush, then find the sculpts own dark regions
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye || n.userData?.isBlush) n.visible = false
  })
})
await page.waitForTimeout(450)
const b64 = (await page.screenshot()).toString('base64')

const sculpt = await page.evaluate(
  async ([b64]) => {
    const g = window.__WTSK__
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
    const x0 = Math.max(0, Math.round(head.x) - 100)
    const y0 = Math.max(0, Math.round(head.y) - 80)
    const w = Math.min(W - x0, 200)
    const h = Math.min(H - y0, 160)

    const lum = (i) => (d[i] + d[i + 1] + d[i + 2]) / 3
    const dark = (i) => lum(i) < 120
    const lab = new Int32Array(w * h)
    const blobs = []
    let cur = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x
        if (lab[idx]) continue
        const px = ((y0 + y) * W + (x0 + x)) * 4
        if (!dark(px)) continue
        cur++
        const st = [idx]
        lab[idx] = cur
        let n = 0
        let sx = 0
        let sy = 0
        let minx = 1e9
        let maxx = -1e9
        let miny = 1e9
        let maxy = -1e9
        while (st.length) {
          const j = st.pop()
          const jy = (j / w) | 0
          const jx = j - jy * w
          if (!dark(((y0 + jy) * W + (x0 + jx)) * 4)) continue
          n++
          sx += jx
          sy += jy
          if (jx < minx) minx = jx
          if (jx > maxx) maxx = jx
          if (jy < miny) miny = jy
          if (jy > maxy) maxy = jy
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = jx + dx
              const ny = jy + dy
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
              const nj = ny * w + nx
              if (lab[nj]) continue
              lab[nj] = cur
              st.push(nj)
            }
          }
        }
        if (n >= 5)
          blobs.push({
            n,
            cx: Math.round(x0 + sx / n),
            cy: Math.round(y0 + sy / n),
            x0: x0 + minx,
            x1: x0 + maxx,
            y0: y0 + miny,
            y1: y0 + maxy,
            w: maxx - minx + 1,
            h: maxy - miny + 1,
          })
      }
    }
    blobs.sort((a, b) => b.n - a.n)
    return { head: { hx: Math.round(head.x), hy: Math.round(head.y) }, blobs: blobs.slice(0, 8) }
  },
  [b64],
)

console.log('\nSCULPT-ONLY DARK REGIONS (procedural eyes hidden):')
for (const b of sculpt.blobs)
  console.log(`  px=${String(b.n).padStart(4)} center=(${b.cx},${b.cy}) box=${b.w}x${b.h} x=${b.x0}..${b.x1} y=${b.y0}..${b.y1}`)

await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye || n.userData?.isBlush) n.visible = true
  })
})

if (sculpt.blobs.length >= 2) {
  const s = sculpt.blobs.slice(0, 2).sort((a, b) => a.cx - b.cx)
  console.log(`\n  sculpt socket separation = ${s[1].cx - s[0].cx}px`)
  if (eyes.length === 2) {
    console.log(`  procedural separation    = ${eyes[1].cx - eyes[0].cx}px`)
    console.log(`  => procedural eyes are ${eyes[1].cx - eyes[0].cx < s[1].cx - s[0].cx ? 'TOO CLOSE TOGETHER' : 'wider'} vs the sculpt sockets`)
    for (let i = 0; i < 2; i++) {
      console.log(`  socket ${i} halfwidth=${(s[i].w / 2).toFixed(1)}px vs eye radius ${eyes[i].rPx}px => ${eyes[i].rPx >= s[i].w / 2 ? 'COVERS' : 'TOO SMALL, dark rim shows'}`)
    }
  }
}

await browser.close()