import { chromium } from 'playwright-core'
const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
const info = await page.evaluate(() => {
  const g = window.__WTSK__
  const out = []
  g.scene.traverse((o) => {
    if (o.isPoints || o.isInstancedMesh) out.push({ type: o.type, geo: o.geometry?.type, mat: o.material?.type, count: o.count })
    if (o.isPoints) o.visible = false
  })
  return out
})
console.log(JSON.stringify(info))
await page.waitForTimeout(400)
await page.screenshot({ path: '.freepi/screenshots/dbg-nopoints.png' })
await browser.close()
