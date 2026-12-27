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
console.log('eye screen centers:', JSON.stringify(eyes))

const cx = Math.round((eyes[0].sx + eyes[1].sx) / 2)
const cy = Math.round((eyes[0].sy + eyes[1].sy) / 2)
const clip = { x: Math.max(0, cx - 80), y: Math.max(0, cy - 60), width: 160, height: 110 }
await page.screenshot({ path: '.freepi/screenshots/face-zoom.png', clip })
console.log('face crop saved:', JSON.stringify(clip))

const b64 = (await page.screenshot()).toString('base64')

const report = await page.evaluate(
  async ([b64, eyes, cx, cy]) => {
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
      return Math.round((d[i] + d[i + 1] + d[i + 2]) / 3)
    }

    // horizontal scanline through each eye centre: expect pupil(dark) -> sclera(light) -> fur(mid)
    const lines = []
    for (const e of eyes) {
      const row = []
      for (let x = e.sx - 26; x <= e.sx + 26; x++) row.push(lum(x, e.sy))
      lines.push({ sx: e.sx, sy: e.sy, row })
    }

    // classify the ring around the pupil: is there a light sclera band?
    const ringInfo = []
    for (const e of eyes) {
      const pupilDark = []
      const lightBand = []
      for (let a = 0; a < 360; a += 10) {
        for (let r = 4; r <= 16; r++) {
          const x = Math.round(e.sx + Math.cos((a * Math.PI) / 180) * r)
          const y = Math.round(e.sy + Math.sin((a * Math.PI) / 180) * r)
          const l = lum(x, y)
          if (r <= 8) pupilDark.push(l)
          else lightBand.push(l)
        }
      }
      ringInfo.push({
        sx: e.sx,
        sy: e.sy,
        pupilMean: Math.round(pupilDark.reduce((s, v) => s + v, 0) / pupilDark.length),
        bandMean: Math.round(lightBand.reduce((s, v) => s + v, 0) / lightBand.length),
        bandMax: Math.max(...lightBand),
        bandMin: Math.min(...lightBand),
      })
    }

    // vertical profile through eye centre: check nothing dark above/below the pupil
    const vert = eyes.map((e) => {
      const col = []
      for (let y = e.sy - 26; y <= e.sy + 26; y++) col.push(lum(e.sx, y))
      return { sx: e.sx, col }
    })

    return { lines, ringInfo, vert, size: [W, H] }
  },
  [b64, eyes, cx, cy],
)

console.log('\nHORIZONTAL SCANLINE (lum, left -> right, 52px):')
for (const l of report.lines) {
  const s = l.row.map((v) => String(v).padStart(3)).join(',')
  console.log(`  y=${l.sy}: ${s}`)
  const dark = l.row.filter((v) => v < 110).length
  const light = l.row.filter((v) => v > 170).length
  console.log(`    dark(<110)=${dark}px  light(>170)=${light}px`)
}

console.log('\nRING ANALYSIS (pupil core vs sclera band):')
for (const r of report.ringInfo) {
  const ok = r.pupilMean < 110 && r.bandMean > r.pupilMean + 40
  console.log(
    `  eye(${r.sx},${r.sy}) pupilMean=${r.pupilMean} bandMean=${r.bandMean} bandMin=${r.bandMin} bandMax=${r.bandMax} => ${ok ? 'PUPIL SURROUNDED BY LIGHTER SCLERA (correct)' : 'NO CONTRAST — sclera not reading'}`,
  )
}

console.log('\nVERTICAL PROFILE (lum top -> bottom):')
for (const v of report.vert) {
  const s = v.col.map((n) => String(n).padStart(3)).join(',')
  console.log(`  x=${v.sx}: ${s}`)
  const darkRuns = []
  let run = 0
  for (const n of v.col) {
    if (n < 110) run++
    else if (run) {
      darkRuns.push(run)
      run = 0
    }
  }
  if (run) darkRuns.push(run)
  console.log(`    dark runs (count of separate dark bands) = ${darkRuns.length} ${JSON.stringify(darkRuns)}`)
}

console.log('\nEYES:', eyes.length, eyes.length === 2 ? 'OK - exactly two' : 'WRONG COUNT')

await browser.close()