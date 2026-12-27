import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })

const VPS = [
  { name: '1080', width: 1920, height: 1080 },
  { name: '800', width: 1280, height: 800 },
  { name: '640', width: 1024, height: 640 },
  { name: 'mobile', width: 390, height: 844, isMobile: true },
]

for (const vp of VPS) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    isMobile: !!vp.isMobile,
    hasTouch: !!vp.isMobile,
  })
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2600)

  const info = await page.evaluate(() => {
    const g = window.__WTSK__
    const out = []
    g.scene.traverse((o) => {
      if (!o.userData?.isEye) return
      const v = new g.THREE.Vector3()
      o.getWorldPosition(v)
      const a = g.screenOf(v.x, v.y, v.z)
      out.push({ sx: Math.round(a.x), sy: Math.round(a.y) })
    })
    return out.sort((p, q) => p.sx - q.sx)
  })

  if (info.length !== 2) {
    console.log(`${vp.name}: WRONG EYE COUNT ${info.length}`)
    await page.close()
    continue
  }

  const b64 = (await page.screenshot()).toString('base64')
  const res = await page.evaluate(
    async ([b64, eyes]) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + b64
      await img.decode()
      const W = img.width
      const H = img.height
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      const c2 = cv.getContext('2d')
      c2.drawImage(img, 0, 0)
      const d = c2.getImageData(0, 0, W, H).data
      const lum = (x, y) => {
        const i = (y * W + x) * 4
        return (d[i] + d[i + 1] + d[i + 2]) / 3
      }
      const dark = (x, y) => lum(x, y) < 110
      const cx = (eyes[0].sx + eyes[1].sx) >> 1
      const cy = (eyes[0].sy + eyes[1].sy) >> 1
      const x0 = Math.max(0, cx - 110)
      const y0 = Math.max(0, cy - 80)
      const w = Math.min(W - x0, 220)
      const h = Math.min(H - y0, 170)
      const lab = new Int32Array(w * h)
      const blobs = []
      let cur = 0
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = y * w + x
          if (lab[idx]) continue
          const ax = x0 + x
          const ay = y0 + y
          if (!dark(ax, ay)) continue
          cur++
          const st = [idx]
          lab[idx] = cur
          let n = 0
          let sx = 0
          let sy = 0
          while (st.length) {
            const j = st.pop()
            const jy = (j / w) | 0
            const jx = j - jy * w
            if (!dark(x0 + jx, y0 + jy)) continue
            n++
            sx += jx
            sy += jy
            for (let dy = -1; dy <= 1; dy++)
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
          if (n >= 8) blobs.push({ n, cx: Math.round(x0 + sx / n), cy: Math.round(y0 + sy / n) })
        }
      }
      // sclera must be lighter than pupil at each eye
      return eyes.map((e) => {
        const near = blobs.filter((b) => Math.hypot(b.cx - e.sx, b.cy - e.sy) < 24).sort((a, b) => b.n - a.n)
        const core = lum(e.sx, e.sy)
        let bandMax = 0
        for (let a = 0; a < 360; a += 8) {
          for (let r = 7; r <= 14; r++) {
            const x = Math.round(e.sx + Math.cos((a * Math.PI) / 180) * r)
            const y = Math.round(e.sy + Math.sin((a * Math.PI) / 180) * r)
            bandMax = Math.max(bandMax, lum(x, y))
          }
        }
        return { blobs: near.length, core: Math.round(core), bandMax: Math.round(bandMax) }
      })
    },
    [b64, info],
  )

  const sep = info[1].sx - info[0].sx
  const ok = res.every((r) => r.blobs === 1 && r.bandMax > r.core + 40)
  console.log(
    `${vp.name.padEnd(6)} ${String(vp.width).padStart(4)}x${String(vp.height).padEnd(4)} ` +
      `eyes@(${info[0].sx},${info[0].sy})(${info[1].sx},${info[1].sy}) sep=${sep}px ` +
      `blobs=[${res.map((r) => r.blobs).join(',')}] core=[${res.map((r) => r.core).join(',')}] ` +
      `band=[${res.map((r) => r.bandMax).join(',')}] => ${ok ? 'OK' : 'CHECK'}`,
  )
  await page.close()
}

await browser.close()