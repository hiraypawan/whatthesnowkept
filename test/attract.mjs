import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.screenshot({ path: '.freepi/screenshots/a1-title-idle.png' })
await page.waitForTimeout(4200)
await page.screenshot({ path: '.freepi/screenshots/a2-title-attract.png' })
const info = await page.evaluate(() => {
  const g = window.__WTSK__
  const on = g.fpLists.main.filter(f => f.revealAt >= 0).length
  return { state: g.state, titleT: +g.titleT.toFixed(2), lit: on }
})
console.log('attract:', JSON.stringify(info))
await page.mouse.click(640, 420)
await page.waitForTimeout(1200)
const run = await page.evaluate(() => {
  const g = window.__WTSK__
  return { state: g.state, lit: g.fpLists.main.filter(f => f.revealAt >= 0).length }
})
console.log('after start:', JSON.stringify(run))
console.log('errors:', JSON.stringify(errors))
await browser.close()
