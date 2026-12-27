import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({
  executablePath: EXE,
  headless: false,
  args: ['--window-position=30,30', '--window-size=1000,940'],
})
const page = await browser.newPage({ viewport: { width: 900, height: 860 } })
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(3200)

// start the run so Nimu leaves the TITLE pose
await page.mouse.click(450, 420)
await page.waitForTimeout(1500)

// keep the camera glued to her face while she idles
const ok = await page.evaluate(() => {
  const g = window.__WTSK__
  if (!g || !g.debugFaceCamera) return 'no-hook'
  window.__faceLock = setInterval(() => g.debugFaceCamera(0.42, 0.52), 120)
  return 'ok'
})
console.log('HOOK=' + ok, 'ERRORS=' + JSON.stringify(errors))
await page.waitForTimeout(150000)