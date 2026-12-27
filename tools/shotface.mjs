import { chromium } from 'playwright-core'
import fs from 'node:fs'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'
fs.mkdirSync('.freepi/screenshots', { recursive: true })

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 })
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2600) // let the sculpt load

// start the run so Nimu is at the start position
await page.mouse.click(450, 460)
await page.waitForTimeout(1400)

// frame the head: park the camera right in front of Nimu's face
const info = await page.evaluate(() => {
  const g = window.__WTSK__
  if (!g || !g.debugFaceCamera) return { ok: false, keys: Object.keys(g || {}) }
  g.debugFaceCamera()
  return { ok: true }
})
await page.waitForTimeout(600)
await page.screenshot({ path: '.freepi/screenshots/face-01.png' })

// also a three-quarter view, which is where floating eyes are most obvious
await page.evaluate(() => window.__WTSK__?.debugFaceCamera?.(0.9))
await page.waitForTimeout(500)
await page.screenshot({ path: '.freepi/screenshots/face-02.png' })

console.log(JSON.stringify({ info, errors }))
await browser.close()