import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 900, height: 760 } })
const errors = []
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()))

await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3600)

const snap = () =>
  page.evaluate(() => {
    const g = window.__WTSK__
    if (!g) return { nohook: true }
    return {
      state: g.state,
      pos: g.pos ? [+g.pos.x.toFixed(3), +g.pos.y.toFixed(3), +g.pos.z.toFixed(3)] : null,
      facing: g.facing != null ? +g.facing.toFixed(3) : null,
      airborne: g.airborne,
      inputMode: g.inputMode,
      mounds: (g.mounds || []).map((m) => ({ p: +m.progress.toFixed(2), done: !!m.done })),
      guide: document.querySelector('.wtsk-guide')?.textContent || null,
      controls: !!document.querySelector('.wtsk-controls'),
    }
  })

const title = await snap()

// start with keyboard (tests the Space path on TITLE)
await page.keyboard.press('Space')
await page.waitForTimeout(900)
const afterSpaceStart = await snap()

// hold W
const p0 = afterSpaceStart.pos
await page.keyboard.down('w')
await page.waitForTimeout(700)
await page.keyboard.up('w')
await page.waitForTimeout(120)
const afterW = await snap()

// hold Shift+W (sprint should cover more ground)
const pBeforeSprint = afterW.pos
await page.keyboard.down('Shift')
await page.keyboard.down('w')
await page.waitForTimeout(700)
await page.keyboard.up('w')
await page.keyboard.up('Shift')
await page.waitForTimeout(120)
const afterSprint = await snap()

// jump
await page.keyboard.press('Space')
await page.waitForTimeout(140)
const midJump = await snap()
await page.waitForTimeout(900)
const afterLand = await snap()

// E dig
const moundsBefore = afterLand.mounds
await page.keyboard.press('e')
await page.waitForTimeout(500)
await page.keyboard.press('e')
await page.waitForTimeout(600)
const afterE = await snap()

const dist = (a, b) => (a && b ? +Math.hypot(a[0] - b[0], a[2] - b[2]).toFixed(3) : null)

console.log(
  JSON.stringify(
    {
      title,
      afterSpaceStart,
      walk: { from: p0, to: afterW.pos, moved: dist(p0, afterW.pos), inputMode: afterW.inputMode },
      sprint: { from: pBeforeSprint, to: afterSprint.pos, moved: dist(pBeforeSprint, afterSprint.pos) },
      jump: { midY: midJump.pos?.[1], landedY: afterLand.pos?.[1], midAirborne: midJump.airborne, groundedAfter: afterLand.airborne },
      dig: { before: moundsBefore, after: afterE.mounds },
      guide: afterE.guide,
      controlsVisible: afterE.controls,
      errors,
    },
    null,
    2,
  ),
)
await browser.close()