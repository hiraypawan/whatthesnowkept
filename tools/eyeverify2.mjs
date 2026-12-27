import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2800)

const modelInfo = await page.evaluate(() => {
  const g = window.__WTSK__
  const proc = []
  g.scene.traverse((o) => {
    if (o.userData?.isEye) {
      const v = new g.THREE.Vector3()
      o.getWorldPosition(v)
      const l = g.nimu.group.worldToLocal(v.clone())
      const a = g.screenOf(v.x, v.y, v.z)
      proc.push({ x: +l.x.toFixed(4), y: +l.y.toFixed(4), z: +l.z.toFixed(4), sx: Math.round(a.x), sy: Math.round(a.y), visible: o.visible })
    }
  })
  return proc.sort((a, b) => a.x - b.x)
})

console.log('PROCEDURAL EYE ANCHORS after patch (model space):')
for (const p of modelInfo) console.log(`  x=${p.x} y=${p.y} z=${p.z}  screen=(${p.sx},${p.sy})`)
const SOCKET_X = 0.1226
const SOCKET_Y = 0.8998
let worstOffset = 0
for (const p of modelInfo) {
  const dx = Math.abs(Math.abs(p.x) - SOCKET_X)
  const dy = Math.abs(p.y - SOCKET_Y)
  worstOffset = Math.max(worstOffset, Math.hypot(dx, dy))
  console.log(`  offset from sculpt socket: dx=${dx.toFixed(4)} dy=${dy.toFixed(4)} => ${Math.hypot(dx, dy).toFixed(4)} units`)
}
console.log(`  worst anchor offset = ${worstOffset.toFixed(4)} model units`)

async function faceBlobs(tag) {
  const b64 = (await page.screenshot()).toString('base64')
  const res = await page.evaluate(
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
      const x0 = Math.max(0, Math.round(head.x) - 90)
      const y0 = Math.max(0, Math.round(head.y) - 70)
      const w = Math.min(W - x0, 180)
      const h = Math.min(H - y0, 130)

      const find = (pred, minPx) => {
        const lab = new Int32Array(w * h)
        const out = []
        let cur = 0
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = y * w + x
            if (lab[idx]) continue
            const px = ((y0 + y) * W + (x0 + x)) * 4
            if (!pred(px)) continue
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
              if (!pred(((y0 + jy) * W + (x0 + jx)) * 4)) continue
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
            if (n >= minPx)
              out.push({ n, cx: Math.round(x0 + sx / n), cy: Math.round(y0 + sy / n), w: maxx - minx + 1, h: maxy - miny + 1 })
          }
        }
        return out.sort((a, b) => b.n - a.n)
      }

      const lum = (i) => (d[i] + d[i + 1] + d[i + 2]) / 3
      return {
        dark: find((i) => lum(i) < 120, 6),
        white: find((i) => lum(i) > 210, 20),
      }
    },
    [b64],
  )
  console.log(`\n[${tag}]`)
  console.log('  DARK blobs:', res.dark.length)
  for (const b of res.dark) console.log(`    px=${String(b.n).padStart(4)} at (${b.cx},${b.cy}) ${b.w}x${b.h}`)
  console.log('  WHITE blobs (sclera):', res.white.length)
  for (const b of res.white) console.log(`    px=${String(b.n).padStart(4)} at (${b.cx},${b.cy}) ${b.w}x${b.h}`)
  return res
}

const visible = await faceBlobs('eyes VISIBLE')

await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye || n.userData?.isBlush) n.visible = false
  })
})
await page.waitForTimeout(400)
const hidden = await faceBlobs('eyes HIDDEN (sculpt only)')
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((n) => {
    if (n.userData?.isEye || n.userData?.isBlush) n.visible = true
  })
})

await page.close()
await browser.close()