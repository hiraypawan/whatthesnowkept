import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
await page.screenshot({ path: '.freepi/screenshots/v01-title.png' })
await page.mouse.click(640, 420)
await page.waitForTimeout(1600)
await page.screenshot({ path: '.freepi/screenshots/v02-run.png' })
// walk a little so Nimu is in motion
const s = await page.evaluate(() => window.__WTSK__.screenOf(-1, 0.1, -5))
await page.mouse.click(s.x, s.y)
await page.waitForTimeout(1500)
await page.screenshot({ path: '.freepi/screenshots/v03-moving.png' })
console.log('state', await page.evaluate(() => window.__WTSK__.state), 'errors', errors)
await browser.close()
