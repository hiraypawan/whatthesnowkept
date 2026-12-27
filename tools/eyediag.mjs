import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2800)

async function blobs(tag, thresh) {
  // Playwright returns a Buffer (the `encoding` option is a Puppeteer-ism).
  const b64 = (await page.screenshot()).toString('base64')
  const meta = await page.evaluate(() => {
    const g = window.__WTSK__
    const p = g.nimu.group.position
    const head = g.screenOf(p.x, p.y + 0.92, p.z)
    return { hx: head.x, hy: head.y }
  })
  const out = await page.evaluate(
    async ([b64, thresh, meta]) => {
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
      const x0 = Math.max(0, Math.round(meta.hx) - 95)
      const y0 = Math.max(0, Math.round(meta.hy) - 75)
      const w = Math.min(W - x0, 190)
      const h = Math.min(H - y0, 150)
      const dark = (i) => d[i] + d[i + 1] + d[i + 2] < thresh
      const lab = new Int32Array(w * h)
      const res = []
      let cur = 0
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const idx = y * w + x
          if (lab[idx]) continue
          if (!dark(((y0 + y) * W + (x0 + x)) * 4)) continue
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
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
              const nx = jx + dx
              const ny = jy + dy
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
              const nj = ny * w + nx
              if (lab[nj]) continue
              lab[nj] = cur
              st.push(nj)
            }
          }
          if (n >= 5)
            res.push({
              n,
              x: Math.round(x0 + sx / n),
              y: Math.round(y0 + sy / n),
              w: maxx - minx + 1,
              h: maxy - miny + 1,
            })
        }
      res.sort((a, b) => b.n - a.n)
      return res.slice(0, 10)
    },
    [b64, thresh, meta],
  )
  console.log(`\n[${tag}] threshold<${thresh}`)
  for (const b of out) console.log(`  blob px=${String(b.n).padStart(4)} at (${b.x},${b.y}) ${b.w}x${b.h}`)
  return out
}

const realEyes = await page.evaluate(() => {
  const g = window.__WTSK__
  const v = new g.THREE.Vector3()
  const o = []
  g.scene.traverse((n) => {
    if (n.userData?.isEye) {
      n.getWorldPosition(v)
      const s = g.screenOf(v.x, v.y, v.z)
      o.push([Math.round(s.x), Math.round(s.y)])
    }
  })
  return o
})
console.log('procedural eye screen pos:', JSON.stringify(realEyes))

const a = await blobs('A: as shipped', 120)
const b = await blobs('A: as shipped, soft shadows', 240)

await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye) n.visible = false
  })
})
await page.waitForTimeout(350)
const c = await blobs('B: procedural eyes HIDDEN', 120)
const c2 = await blobs('B: procedural eyes HIDDEN, soft shadows', 240)

await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye) n.visible = true
  })
})
await page.waitForTimeout(300)

console.log('\nSUMMARY')
console.log('  hard-dark blobs with eyes visible :', a.length)
console.log('  hard-dark blobs with eyes hidden  :', c.length)
console.log('  => extra dark regions come from the SCULPT:', c.length > 0 ? 'YES' : 'no')
await browser.close()