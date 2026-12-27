import { chromium } from 'playwright-core'
const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto('http://localhost:5175/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)

// 1. W from TITLE starts the run
await page.keyboard.down('w')
await page.waitForTimeout(1000)
await page.keyboard.up('w')
console.log('1. after W from TITLE:', await page.evaluate(() => window.__WTSK__.state))

// 2. W speed (off-path, start z=8): expect ~4.5 m/s * 1.2s = 5.4m, not 2.16m
const before = await page.evaluate(() => ({ x: window.__WTSK__.pos.x, z: window.__WTSK__.pos.z }))
await page.keyboard.down('w')
await page.waitForTimeout(1200)
await page.keyboard.up('w')
const after = await page.evaluate(() => ({ x: window.__WTSK__.pos.x, z: window.__WTSK__.pos.z }))
console.log('2. W distance:', Math.hypot(after.x - before.x, after.z - before.z).toFixed(2), 'm (expect >= 4.5)')

// 3. tap on snow: target must stay null
const scr = await page.evaluate(() => window.__WTSK__.screenOf(0, 0.1, -10))
await page.mouse.click(scr.x, scr.y)
await page.waitForTimeout(300)
console.log('3. target after tap:', await page.evaluate(() => window.__WTSK__.target))
console.log('   pos after tap:', await page.evaluate(() => ({ x: +window.__WTSK__.pos.x.toFixed(2), z: +window.__WTSK__.pos.z.toFixed(2) })))

// 4. D still moves right, A left, S back
const p0 = await page.evaluate(() => window.__WTSK__.pos.x)
await page.keyboard.down('d'); await page.waitForTimeout(600); await page.keyboard.up('d')
const p1 = await page.evaluate(() => window.__WTSK__.pos.x)
console.log('4. D moved x:', (p1 - p0).toFixed(2), '(expect > 0)')
await browser.close()