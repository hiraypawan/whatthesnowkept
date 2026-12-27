import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'laptop', width: 1440, height: 900 },
  { name: 'small', width: 1024, height: 640 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
]

const SEL = [
  '.game-title',
  '.title-tagline',
  '.title-tap',
  '.guide-btn',
  '.title-keys',
  '.today-route',
  '.credit',
  '.wtsk-guide',
  '.wtsk-controls',
]

for (const vp of VIEWPORTS) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.name === 'mobile',
    hasTouch: vp.name === 'mobile',
  })
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2000)

  const rects = await page.evaluate((sel) => {
    const out = {}
    for (const s of sel) {
      const el = document.querySelector(s)
      if (!el) { out[s] = null; continue }
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      out[s] = {
        y: +r.y.toFixed(1), b: +r.bottom.toFixed(1),
        x: +r.x.toFixed(1), r: +r.right.toFixed(1),
        vis: cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.02,
        text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 44),
      }
    }
    return out
  }, SEL)

  let char = null
  try {
    char = await page.evaluate(() => {
      const g = window.__WTSK__
      const p = g.nimu.group.position
      const a = g.screenOf(p.x, p.y + 1.35, p.z)
      const b = g.screenOf(p.x, p.y, p.z)
      return { headY: a.y, feetY: b.y, x: b.x }
    })
  } catch {}

  const overlaps = []
  const flat = SEL.filter((k) => rects[k] && rects[k].vis)
  for (let i = 0; i < flat.length; i++) {
    for (let j = i + 1; j < flat.length; j++) {
      const A = rects[flat[i]]
      const B = rects[flat[j]]
      const ox = Math.min(A.r, B.r) - Math.max(A.x, B.x)
      const oy = Math.min(A.b, B.b) - Math.max(A.y, B.y)
      if (ox > 1 && oy > 1) overlaps.push(`${flat[i]} x ${flat[j]} = ${ox.toFixed(0)}x${oy.toFixed(0)}`)
    }
  }

  console.log(`\n=== ${vp.name} ${vp.width}x${vp.height} ===`)
  for (const k of SEL) {
    const r = rects[k]
    if (!r) { console.log(`  ${k.padEnd(16)} (absent)`); continue }
    console.log(`  ${k.padEnd(16)} y=${String(r.y).padStart(5)}..${String(r.b).padStart(5)} x=${String(r.x).padStart(5)}..${String(r.r).padStart(5)} vis=${r.vis ? 'Y' : 'n'} "${r.text}"`)
  }
  if (char) console.log(`  CHARACTER        x=${char.x.toFixed(0)} headY=${char.headY.toFixed(0)} feetY=${char.feetY.toFixed(0)}`)
  console.log('  OVERLAPS:', overlaps.length ? JSON.stringify(overlaps) : 'none')

  if (char) {
    for (const k of flat) {
      const r = rects[k]
      const ox = Math.min(r.r, char.x + 70) - Math.max(r.x, char.x - 70)
      const oy = Math.min(r.b, char.feetY) - Math.max(r.y, char.headY)
      if (ox > 1 && oy > 1) console.log(`  CHAR COVERS ${k} by ${ox.toFixed(0)}x${oy.toFixed(0)}`)
    }
  }
  await page.screenshot({ path: `.freepi/screenshots/title-${vp.name}.png` })
  await page.close()
}

await browser.close()