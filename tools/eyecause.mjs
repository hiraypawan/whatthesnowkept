import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2800)

const eyes = await page.evaluate(() => {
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
console.log('eye centres:', JSON.stringify(eyes))

async function measure(tag) {
  await page.waitForTimeout(320)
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

      const cx = (eyes[0].sx + eyes[1].sx) >> 1
      const cy = (eyes[0].sy + eyes[1].sy) >> 1
      const x0 = Math.max(0, cx - 110)
      const y0 = Math.max(0, cy - 80)
      const w = Math.min(W - x0, 220)
      const h = Math.min(H - y0, 170)

      const dark = (x, y) => lum(x, y) < 110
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

      // per-eye: how many dark blobs are near it, and how much dark sits in the
      // ring just outside the pupil (radius 9..15px) = leftover socket / shadow
      const per = []
      for (const e of eyes) {
        const near = blobs
          .filter((b) => Math.hypot(b.cx - e.sx, b.cy - e.sy) < 26)
          .sort((a, b) => b.n - a.n)
        let ringDark = 0
        let ringTot = 0
        for (let a = 0; a < 360; a += 6) {
          for (let r = 9; r <= 15; r++) {
            const x = Math.round(e.sx + Math.cos((a * Math.PI) / 180) * r)
            const y = Math.round(e.sy + Math.sin((a * Math.PI) / 180) * r)
            ringTot++
            if (lum(x, y) < 110) ringDark++
          }
        }
        per.push({ sx: e.sx, sy: e.sy, blobsNear: near, ringDarkPct: Math.round((100 * ringDark) / ringTot) })
      }
      return per
    },
    [b64, eyes],
  )

  console.log(`\n[${tag}]`)
  let worst = 0
  for (const e of res) {
    console.log(`  eye(${e.sx},${e.sy}) blobsNear=${e.blobsNear.length} ringDark=${e.ringDarkPct}%`)
    for (const b of e.blobsNear) console.log(`     px=${b.n} at (${b.cx},${b.cy}) d=${Math.hypot(b.cx - e.sx, b.cy - e.sy).toFixed(0)}`)
    worst = Math.max(worst, e.blobsNear.length)
  }
  return worst
}

// A: as shipped
await measure('A shipped')

// B: eyeballs stop casting shadows
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((o) => {
    if (o.userData?.isEye) o.traverse((c) => { if (c.isMesh) c.castShadow = false })
  })
})
const wB = await measure('B eye meshes castShadow=false')

// C: restore shadows, enlarge the eyeball to fill the socket
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((o) => {
    if (o.userData?.isEye) {
      o.traverse((c) => { if (c.isMesh) c.castShadow = true })
      o.scale.setScalar(1.3)
    }
  })
})
const wC = await measure('C eyeball 1.3x (shadows on)')

// D: both
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((o) => {
    if (o.userData?.isEye) o.traverse((c) => { if (c.isMesh) c.castShadow = false })
  })
})
const wD = await measure('D eyeball 1.3x + no castShadow')

// E: eyes hidden entirely = the sculpt's own sockets, for reference
await page.evaluate(() => {
  window.__WTSK__.scene.traverse((o) => {
    if (o.userData?.isEye || o.userData?.isBlush) o.visible = false
  })
})
await measure('E sculpt sockets only (reference)')

console.log('\nVERDICT')
console.log('  max dark blobs per eye:', JSON.stringify({ A: wA ?? 'n/a', B: wB, C: wC, D: wD }))
await browser.close()