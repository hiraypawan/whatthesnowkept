import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2600)

// 1. where ARE the real eyes on screen?
const eyes = await page.evaluate(() => {
  const g = window.__WTSK__
  const v = new g.THREE.Vector3()
  const out = []
  g.scene.traverse((o) => {
    if (o.userData?.isEye) {
      o.getWorldPosition(v)
      const s = g.screenOf(v.x, v.y, v.z)
      out.push([+s.x.toFixed(1), +s.y.toFixed(1), +v.z.toFixed(2)])
    }
  })
  const p = g.nimu.group.position
  return { eyes: out, charX: g.screenOf(p.x, p.y + 0.9, p.z).x, charY: g.screenOf(p.x, p.y + 0.9, p.z).y }
})

console.log('screen eye positions', JSON.stringify(eyes.eyes))

const b64 = await page.screenshot({ encoding: 'base64' })

// 2. connected-component labelling of DARK and WHITE blobs around the face
const res = await page.evaluate(
  async ([b64, eyePts]) => {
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

    const cx0 = Math.round(eyePts.charX)
    const cy0 = Math.round(eyePts.charY)
    const x0 = Math.max(0, cx0 - 130)
    const x1 = Math.min(W, cx0 + 130)
    const y0 = Math.max(0, cy0 - 110)
    const y1 = Math.min(H, cy0 + 90)
    const w = x1 - x0
    const h = y1 - y0

    const isDark = (i) => d[i] + d[i + 1] + d[i + 2] < 105
    const label = new Int32Array(w * h).fill(0)
    const blobs = []
    let cur = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x
        if (label[idx]) continue
        const px = ((y0 + y) * W + (x0 + x)) * 4
        if (!isDark(px)) continue
        cur++
        const stack = [idx]
        label[idx] = cur
        let n = 0
        let sx = 0
        let sy = 0
        let minY = 1e9
        let maxY = -1e9
        while (stack.length) {
          const j = stack.pop()
          const jy = (j / w) | 0
          const jx = j - jy * w
          const jp = ((y0 + jy) * W + (x0 + jx)) * 4
          if (!isDark(jp)) continue
          n++
          sx += jx
          sy += jy
          if (jy < minY) minY = jy
          if (jy > maxY) maxY = jy
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = jx + dx
            const ny = jy + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const nj = ny * w + nx
            if (label[nj]) continue
            label[nj] = cur
            stack.push(nj)
          }
        }
        if (n >= 6) blobs.push({ n, x: +(x0 + sx / n).toFixed(1), y: +(y0 + sy / n).toFixed(1), hgt: maxY - minY + 1 })
      }
    }
    blobs.sort((a, b) => b.n - a.n)
    return { box: [x0, y0, x1, y1], blobs: blobs.slice(0, 12) }
  },
  [b64, eyes],
)

console.log('crop box', JSON.stringify(res.box))
for (const b of res.blobs) {
  const match = eyes.eyes
    .map((e) => ({ d: Math.hypot(e[0] - b.x, e[1] - b.y) }))
    .sort((a, b2) => a.d - b2.d)[0]
  console.log(`dark blob px=${String(b.n).padStart(4)} at (${b.x},${b.y}) h=${b.hgt} nearestRealEye=${match.d.toFixed(1)}px ${match.d < 18 ? 'MATCHES EYE' : '** UNEXPLAINED **'}`)
}

await browser.close()