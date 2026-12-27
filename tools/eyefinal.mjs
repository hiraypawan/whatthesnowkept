import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })

const VPS = [
  { name: '1080', width: 1920, height: 1080 },
  { name: '800', width: 1280, height: 800 },
  { name: '640', width: 1024, height: 640 },
  { name: 'tablet', width: 768, height: 1024 },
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
    // also the blush anchors, so we can name any blob that belongs to them
    const blush = []
    g.scene.traverse((o) => {
      if (!o.userData?.isBlush) return
      const v = new g.THREE.Vector3()
      o.getWorldPosition(v)
      const a = g.screenOf(v.x, v.y, v.z)
      blush.push({ sx: Math.round(a.x), sy: Math.round(a.y) })
    })
    return { eyes: out.sort((p, q) => p.sx - q.sx), blush }
  })

  const b64 = (await page.screenshot()).toString('base64')
  const res = await page.evaluate(
    async ([b64, eyes, blush]) => {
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
      const px = (x, y) => {
        const i = (y * W + x) * 4
        return [d[i], d[i + 1], d[i + 2]]
      }
      const lumAt = (x, y) => {
        const [r, g, b] = px(x, y)
        return (r + g + b) / 3
      }
      const isInk = (x, y) => {
        const [r, g, b] = px(x, y)
        // pupil is near-neutral dark; blush is reddish (r much higher than b)
        return (r + g + b) / 3 < 120 && r - b < 26
      }

      const cx = (eyes[0].sx + eyes[1].sx) >> 1
      const cy = (eyes[0].sy + eyes[1].sy) >> 1
      const x0 = Math.max(0, cx - 100)
      const y0 = Math.max(0, cy - 80)
      const w = Math.min(W - x0, 200)
      const h = Math.min(H - y0, 150)
      const lab = new Int32Array(w * h)
      const blobs = []
      let cur = 0
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = y * w + x
          if (lab[idx]) continue
          const ax = x0 + x
          const ay = y0 + y
          if (!isInk(ax, ay)) continue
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
            if (!isInk(x0 + jx, y0 + jy)) continue
            n++
            sx += jx
            sy += jy
            if (jx < minx) minx = jx
            if (jx > maxx) maxx = jx
            if (jy < miny) miny = jy
            if (jy > maxy) maxy = jy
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
          if (n >= 8)
            blobs.push({
              n,
              cx: Math.round(x0 + sx / n),
              cy: Math.round(y0 + sy / n),
              w: maxx - minx + 1,
              h: maxy - miny + 1,
            })
        }
      }

      // assign every ink blob to its owner: eye pupil or blush cheek
      const out = eyes.map((e) => ({ eye: e, pupils: [], bandMax: 0 }))
      for (const b of blobs) {
        let bi = -1
        let bd = 1e9
        out.forEach((o, i) => {
          const d2 = Math.hypot(o.eye.sx - b.cx, o.eye.sy - b.cy)
          if (d2 < bd) {
            bd = d2
            bi = i
          }
        })
        if (bi >= 0 && bd < 9) out[bi].pupils.push({ ...b, d: +bd.toFixed(1) })
      }
      // fallback: nearest blob even if slightly further, plus sclera check
      for (const o of out) {
        if (!o.pupils.length) {
          const cand = blobs
            .map((b) => ({ ...b, d: Math.hypot(b.cx - o.eye.sx, b.cy - o.eye.sy) }))
            .sort((a, b) => a.d - b.d)[0]
          if (cand && cand.d < 14) o.pupils.push(cand)
        }
        for (let a = 0; a < 360; a += 8) {
          for (let r = 7; r <= 13; r++) {
            const x = Math.round(o.eye.sx + Math.cos((a * Math.PI) / 180) * r)
            const y = Math.round(o.eye.sy + Math.sin((a * Math.PI) / 180) * r)
            o.bandMax = Math.max(o.bandMax, lumAt(x, y))
          }
        }
      }

      // which blobs are near a blush anchor (so we can report them as cheeks)
      const leftovers = blobs.filter((b) => !out.some((o) => o.pupils.some((p) => p.cx === b.cx && p.cy === b.cy)))
      const leftoverInfo = leftovers.map((b) => ({
        ...b,
        dBlush: Math.min(...blush.map((x) => Math.hypot(x.sx - b.cx, x.sy - b.cy))),
      }))
      return { out, leftoverInfo, blush }
    },
    [b64, eyes.eyes, eyes.blush],
  )

  const sep = eyes.eyes[1].sx - eyes.eyes[0].sx
  const okAll = res.out.every((o) => o.pupils.length === 1 && o.bandMax > 170)
  console.log(
    `\n${vp.name} ${vp.width}x${vp.height}  eyes@(${eyes.eyes[0].sx},${eyes.eyes[0].sy})(${eyes.eyes[1].sx},${eyes.eyes[1].sy}) sep=${sep}px  blush@${JSON.stringify(eyes.blush.map((b) => [b.sx, b.sy]))}`,
  )
  for (const o of res.out) {
    console.log(
      `   eye(${o.eye.sx},${o.eye.sy}): pupils=${o.pupils.length} ${o.pupils.map((p) => `${p.w}x${p.h}px@d${p.d}`).join(' ')} scleraBandMax=${Math.round(o.bandMax)}`,
    )
  }
  for (const b of res.leftoverInfo) {
    console.log(`   other ink blob ${b.w}x${b.h}@(${b.cx},${b.cy})  nearest blush ${b.dBlush.toFixed(0)}px => ${b.dBlush < 14 ? 'CHEEK BLUSH' : 'UNEXPLAINED'}`)
  }
  console.log(`   VERDICT: ${okAll ? 'ONE PUPIL + LIGHT SCLERA PER EYE - OK' : 'CHECK'}`)

  await page.close()
}

await browser.close()