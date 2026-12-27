import { chromium } from 'playwright-core'
const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const kinds = await page.evaluate(() => {
  const g = window.__WTSK__
  const out = []
  g.scene.traverse((o) => {
    if (o.isMesh || o.isSprite || o.isPoints) out.push({ t: o.type, geo: o.geometry?.type, mat: o.material?.type, vis: o.visible, map: !!o.material?.map })
  })
  g.scene.traverse((o) => { if (o.isInstancedMesh) o.visible = false })
  return out
})
await page.waitForTimeout(300)
await page.screenshot({ path: '.freepi/screenshots/dbg-nofp.png' })
console.log(kinds.length)
await browser.close()
