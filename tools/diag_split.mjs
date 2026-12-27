import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = 'http://localhost:5173/'
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
})
const page = await ctx.newPage()
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
await page.touchscreen.tap(195, 420)
await page.waitForTimeout(400)

const state = () => page.evaluate(() => window.__WTSK__.state)
const pos = () => page.evaluate(() => ({ x: window.__WTSK__.pos.x, z: window.__WTSK__.pos.z }))
const screenOf = (x, y, z) => page.evaluate(([x, y, z]) => window.__WTSK__.screenOf(x, y, z), [x, y, z])

// What does a tap at the projection of (x,0,z) actually resolve to on the ground?
const resolve = async (sx, sy) =>
  page.evaluate(([sx, sy]) => {
    const g = window.__WTSK__
    const rc = new g.THREE.Raycaster()
    const ndc = new g.THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1)
    rc.setFromCamera(ndc, g.camera)
    const hits = rc.intersectObjects(g.scene.children, true).filter((h) => h.object.geometry?.type === 'PlaneGeometry')
    return hits[0] ? [+hits[0].point.x.toFixed(2), +hits[0].point.y.toFixed(2), +hits[0].point.z.toFixed(2)] : null
  }, [sx, sy])

// camera height/angle context
console.log('camera', JSON.stringify(await page.evaluate(() => ({
  pos: [+window.__WTSK__.camera.position.x.toFixed(2), +window.__WTSK__.camera.position.y.toFixed(2), +window.__WTSK__.camera.position.z.toFixed(2)],
  camYaw: +window.__WTSK__.camYaw.toFixed(3),
}))))
console.log('start pos', JSON.stringify(await pos()))

for (const [x, z] of [[-1, -5], [-2, -19]]) {
  console.log(`\n--- walk toward ${x},${z} ---`)
  for (let attempt = 0; attempt < 6; attempt++) {
    const p = await pos()
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < 0.5) { console.log('  arrived'); break }
    const s = await screenOf(x, 0.1, z)
    const onscreen = s.x >= 0 && s.x <= 390 && s.y >= 0 && s.y <= 844
    console.log(`  attempt ${attempt} pos=(${p.x.toFixed(2)},${p.z.toFixed(2)}) d=${d.toFixed(2)} screen=(${s.x.toFixed(0)},${s.y.toFixed(0)}) onscreen=${onscreen} resolves=${JSON.stringify(await resolve(s.x, s.y))}`)
    await page.touchscreen.tap(s.x, s.y)
    const tA = Date.now()
    while (Date.now() - tA < 6000) {
      await page.waitForTimeout(80)
      if (await page.evaluate(() => !window.__WTSK__.target)) break
      if ((await state()) !== 'RUN') break
    }
    console.log(`    -> pos=(${(await pos()).x.toFixed(2)},${(await pos()).z.toFixed(2)})`)
  }
}
await browser.close()