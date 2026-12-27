import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
page.on('console', m => console.log('console:', m.type(), m.text().slice(0,200)))
page.on('pageerror', e => console.log('pageerror:', String(e).slice(0,300)))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.mouse.click(640, 420)
await page.waitForTimeout(500)
const info = async (label) => console.log(label, await page.evaluate(() => { const g = window.__WTSK__; return { state: g.state, pos: [g.pos.x.toFixed(2), g.pos.z.toFixed(2)], target: g.target ? [g.target.x.toFixed(2), g.target.z.toFixed(2)] : null, moundProg: g.mounds.map(m=>m.progress.toFixed(2)), fpMain: g.fpLists.main.filter(f=>f.revealAt>=0).length } }))
await info('after start')
const p = await page.evaluate(() => window.__WTSK__.screenOf(-1, 0.1, -5))
console.log('screen of (-1,-5):', p)
await page.mouse.click(p.x, p.y)
await page.waitForTimeout(300)
await info('after click -1,-5')
await page.waitForTimeout(1500)
await info('after 1.5s')
// dig mound
const m = await page.evaluate(() => window.__WTSK__.screenOf(0, 0.3, 5.2))
console.log('mound screen:', m)
await page.mouse.move(m.x, m.y); await page.mouse.down()
for (let i=1;i<=15;i++){ await page.mouse.move(m.x+i*14, m.y-i*3); await page.waitForTimeout(16) }
await page.mouse.up(); await page.waitForTimeout(200)
await info('after drag1')
for (let pass=0; pass<3; pass++){
  await page.mouse.move(m.x, m.y); await page.mouse.down()
  for (let i=1;i<=15;i++){ await page.mouse.move(m.x+i*14, m.y-i*3); await page.waitForTimeout(16) }
  await page.mouse.up(); await page.waitForTimeout(150)
  await info('after drag'+(pass+2))
}
await browser.close()
