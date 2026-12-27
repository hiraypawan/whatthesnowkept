import { chromium } from 'playwright-core'
const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto('http://localhost:5175/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.mouse.click(640, 420)
await page.waitForTimeout(600)
await page.screenshot({ path: './.freepi/screenshots/m01-run-panel.png' })
const panel = await page.locator('.mission-panel').innerText()
console.log('PANEL:\n' + panel)
const driveTo = async (x, z) => {
  const start = Date.now()
  while (Date.now() - start < 12000) {
    if (await page.evaluate(([x, z]) => Math.hypot(window.__WTSK__.pos.x - x, window.__WTSK__.pos.z - z) < 0.45, [x, z])) return true
    if ((await page.evaluate(() => window.__WTSK__.state)) !== 'RUN') return false
    const pos = await page.evaluate(() => ({ x: window.__WTSK__.pos.x, z: window.__WTSK__.pos.z }))
    const dx = x - pos.x, dz = z - pos.z
    if (Math.hypot(dx, dz) < 0.45) return true
    const yaw = await page.evaluate(() => window.__WTSK__.camYaw)
    const dotF = dx * Math.sin(yaw) - dz * Math.cos(yaw)
    const dotR = dx * Math.cos(yaw) + dz * Math.sin(yaw)
    const k = Math.abs(dotF) > Math.abs(dotR) ? (dotF > 0 ? 'w' : 's') : dotR > 0 ? 'd' : 'a'
    await page.keyboard.down(k)
    await page.waitForTimeout(90)
    await page.keyboard.up(k)
  }
  return false
}
const walkTo = driveTo
for (const [x, z] of [[-2, -19], [-4, -23], [-5, -28], [-3, -34], [-1, -38], [0, -39.8]]) await walkTo(x, z)
await page.waitForTimeout(300)
console.log('state at cabin:', await page.evaluate(() => window.__WTSK__.state))
await page.screenshot({ path: './.freepi/screenshots/m02-memory-panel.png' })
await page.waitForTimeout(5000)
await page.screenshot({ path: './.freepi/screenshots/m03-results-chapter.png' })
console.log('RESULTS CARD:\n' + await page.locator('.results-card').innerText())
console.log('btn:', await page.locator('.retry-btn').innerText())
await browser.close()