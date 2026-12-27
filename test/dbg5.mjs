import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' })
const p = await ctx.newPage()
p.on('pageerror', e => console.log('pageerror', String(e)))
await p.goto('http://localhost:5173/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200)
await p.touchscreen.tap(195, 420); await p.waitForTimeout(500)
const m = await p.evaluate(() => window.__WTSK__.screenOf(0, 0.3, 5.2))
console.log('mound screen', m)
const mounds0 = await p.evaluate(() => window.__WTSK__.mounds.map(m => ({ x: m.mesh.position.x, z: m.mesh.position.z, done: m.done, prog: m.progress, y: m.mesh.position.y })))
console.log(JSON.stringify(mounds0))
for (let i = 0; i < 3; i++) {
  await p.touchscreen.tap(m.x, m.y)
  await p.waitForTimeout(100)
  console.log('after tap', i, JSON.stringify(await p.evaluate(() => window.__WTSK__.mounds.map(m => ({ done: m.done, prog: m.progress })))))
}
await p.waitForTimeout(400)
console.log('final', JSON.stringify(await p.evaluate(() => ({ mounds: window.__WTSK__.mounds.map(m => ({ done: m.done, prog: m.progress })), st: window.__WTSK__.state }))))
await b.close()
