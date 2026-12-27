import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'
const OUT = process.env.WTSK_OUT || './.freepi/screenshots'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2200)
await page.screenshot({ path: `${OUT}/t01-title.png` })

const state = async () => page.evaluate(() => window.__WTSK__?.state)
const screenOf = async (x, y, z) => page.evaluate(([x, y, z]) => window.__WTSK__.screenOf(x, y, z), [x, y, z])

// start
await page.mouse.click(640, 420)
await page.waitForTimeout(700)
console.log('state after tap:', await state())
await page.screenshot({ path: `${OUT}/t02-run-start.png` })

// dig first mound: drag on it in several passes
const digMound = async (x, z, passes = 3) => {
  for (let pass = 0; pass < passes; pass++) {
    const p = await screenOf(x, 0.3, z)
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    for (let i = 1; i <= 16; i++) {
      await page.mouse.move(p.x + i * 12, p.y - i * 4)
      await page.waitForTimeout(16)
    }
    await page.mouse.up()
    await page.waitForTimeout(120)
  }
}
await digMound(0, 5.2)
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/t03-first-dig.png` })
await page.waitForTimeout(900)
await page.screenshot({ path: `${OUT}/t04-surprise.png` })

// move along main trail to split using taps
const walkTo = async (x, z, timeout = 9000) => {
  const p = await screenOf(x, 0.1, z)
  await page.mouse.click(p.x, p.y)
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const d = await page.evaluate(
      ([x, z]) => {
        const g = window.__WTSK__
        return Math.hypot(g.pos.x - x, g.pos.z - z)
      },
      [x, z],
    )
    if (d < 0.35) return true
    if ((await state()) !== 'RUN') return false
    await page.waitForTimeout(80)
  }
  return false
}

console.log('walk 1:', await walkTo(-1, -5))
await page.waitForTimeout(200)
await page.screenshot({ path: `${OUT}/t05-mid.png` })
console.log('walk split:', await walkTo(-2, -17.2))
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}/t07-split-shadow.png` })

// lantern route to cabin
console.log('walk lantern1:', await walkTo(-4.6, -24))
await page.waitForTimeout(200)
await page.screenshot({ path: `${OUT}/t08-lantern-trail.png` })
console.log('walk lantern2:', await walkTo(-3.4, -34))
console.log('walk cabin:', await walkTo(0, -38.6))
await page.waitForTimeout(900)
console.log('state at memory:', await state())
await page.screenshot({ path: `${OUT}/t09-memory.png` })
await page.waitForTimeout(4200)
console.log('state after memory:', await state())
await page.screenshot({ path: `${OUT}/t10-results.png` })

console.log('console errors:', JSON.stringify(errors.slice(0, 8)))
await browser.close()
