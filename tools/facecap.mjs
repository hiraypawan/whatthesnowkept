import { chromium } from 'playwright-core'
import fs from 'node:fs'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'
fs.mkdirSync('.freepi/screenshots', { recursive: true })

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 720, height: 720 }, deviceScaleFactor: 2 })
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3500)
await page.mouse.click(360, 300)
await page.waitForTimeout(1200)

const res = await page.evaluate(() => {
  const g = window.__WTSK__
  if (!g) return { ok: false, why: 'no __WTSK__' }
  if (!g.debugFaceCamera) return { ok: false, why: 'no debugFaceCamera', keys: Object.keys(g) }
  return { ok: true }
})

const shots = [0, 0.5, 1.05]
for (let i = 0; i < shots.length; i++) {
  await page.evaluate((yaw) => window.__WTSK__?.debugFaceCamera?.(yaw, 0.5), shots[i])
  await page.waitForTimeout(350)
  await page.screenshot({ path: `.freepi/screenshots/eye-${i}.png` })
}
console.log(JSON.stringify({ res, errors }))
await browser.close()