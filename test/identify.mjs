import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const res = await page.evaluate(() => {
  const g = window.__WTSK__
  const rect = g.renderer.domElement.getBoundingClientRect()
  const ndc = { x: (920 / rect.width) * 2 - 1, y: -((555 / rect.height) * 2 - 1) }
  g.raycaster.setFromCamera(ndc, g.camera)
  const hits = g.raycaster.intersectObjects(g.scene.children, true)
  return hits.slice(0, 6).map(h => ({ type: h.object.type, geo: h.object.geometry?.type, mat: h.object.material?.type, color: h.object.material?.color?.getHexString?.(), dist: +h.distance.toFixed(1), point: h.point.toArray().map(v=>+v.toFixed(1)) }))
})
console.log(JSON.stringify(res, null, 1))
await page.screenshot({ path: '.freepi/screenshots/t00-id.png' })
await browser.close()
