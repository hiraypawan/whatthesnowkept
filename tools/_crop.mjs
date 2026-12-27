import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' })
await page.waitForTimeout(2000)
await page.screenshot({ path: '.freepi/screenshots/crop-snow.png', clip: { x: 1010, y: 100, width: 110, height: 110 } })
await browser.close()
