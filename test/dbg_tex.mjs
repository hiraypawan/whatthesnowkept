import { chromium } from 'playwright-core'
const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const res = await page.evaluate(() => {
  const g = window.__WTSK__
  let fp = null
  g.scene.traverse((o) => { if (o.isInstancedMesh) fp = o })
  const m = fp.material
  const img = m.map.image
  const c2 = document.createElement('canvas'); c2.width = 128; c2.height = 128
  const x = c2.getContext('2d'); x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, 128, 128).data
  const px = (a, b) => Array.from(d.slice((b * 128 + a) * 4, (b * 128 + a) * 4 + 4))
  return { corner: px(4, 4), center: px(64, 78), top: px(64, 30), mapSize: [img.width, img.height], matOpacity: m.opacity, blending: m.blending, visible: fp.visible }
})
console.log(JSON.stringify(res))
await browser.close()
