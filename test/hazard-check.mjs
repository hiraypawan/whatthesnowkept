import { chromium } from 'playwright-core'
const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto('http://localhost:5175/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.mouse.click(640, 400)
await page.waitForTimeout(300)
const driveTo = async (x, z) => {
  const start = Date.now()
  while (Date.now() - start < 12000) {
    if (await page.evaluate(([x, z]) => Math.hypot(window.__WTSK__.pos.x - x, window.__WTSK__.pos.z - z) < 0.45, [x, z])) return true
    if ((await page.evaluate(() => window.__WTSK__.state)) !== 'RUN') return false
    const p = await page.evaluate(() => ({ x: window.__WTSK__.pos.x, z: window.__WTSK__.pos.z }))
    const dx = x - p.x, dz = z - p.z
    if (Math.hypot(dx, dz) < 0.45) return true
    const yaw = await page.evaluate(() => window.__WTSK__.camYaw)
    const dotF = dx * Math.sin(yaw) - dz * Math.cos(yaw)
    const dotR = dx * Math.cos(yaw) + dz * Math.sin(yaw)
    const k = Math.abs(dotF) > Math.abs(dotR) ? (dotF > 0 ? 'w' : 's') : dotR > 0 ? 'd' : 'a'
    await page.keyboard.down(k); await page.waitForTimeout(90); await page.keyboard.up(k)
  }
  return false
}
await driveTo(-1, -5); await driveTo(-2, -19); await driveTo(1, -22); await driveTo(1.5, -25.4)
console.log('hazards:', await page.evaluate(() => window.__WTSK__.hazards.map(h => ({ x: +h.x.toFixed(2), z: +h.z.toFixed(2), r: +h.r.toFixed(2) }))))
console.log('state:', await page.evaluate(() => window.__WTSK__.state), 'pos:', await page.evaluate(() => ({ x: +window.__WTSK__.pos.x.toFixed(2), z: +window.__WTSK__.pos.z.toFixed(2) })))
const hz = await page.evaluate(() => window.__WTSK__.hazards[0])
console.log('driving to', hz)
await driveTo(hz.x, hz.z)
await page.waitForTimeout(600)
console.log('after:', await page.evaluate(() => ({ state: window.__WTSK__.state, hint: window.__WTSK__.hintOpen, failing: window.__WTSK__.failing, pos: { x: +window.__WTSK__.pos.x.toFixed(2), z: +window.__WTSK__.pos.z.toFixed(2) } })))
await browser.close()