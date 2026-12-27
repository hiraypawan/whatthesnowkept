import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
await page.mouse.click(640, 420)
await page.waitForTimeout(400)

const screenOf = (x, y, z) => page.evaluate(([x, y, z]) => window.__WTSK__.screenOf(x, y, z), [x, y, z])
const st = () => page.evaluate(() => {
  const g = window.__WTSK__
  return {
    pos: [+g.pos.x.toFixed(2), +g.pos.y.toFixed(2), +g.pos.z.toFixed(2)],
    target: g.target ? [+g.target.x.toFixed(2), +g.target.z.toFixed(2)] : null,
    state: g.state, hint: g.hintOpen, failing: g.failing,
    hazards: g.hazards.map((h) => [+h.x.toFixed(2), +h.z.toFixed(2), +h.r.toFixed(2)]),
    terrainAtTarget: g.target ? +g.world?.terrainY?.(g.target.x, g.target.z)?.toFixed?.(2) : null,
  }
})

async function walk(label, x, z) {
  const p = await screenOf(x, 0.1, z)
  // what world point does that screen pixel actually resolve to?
  const resolved = await page.evaluate(([sx, sy]) => {
    const g = window.__WTSK__
    const THREE = g.THREE
    const rc = new THREE.Raycaster()
    const ndc = new THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1)
    rc.setFromCamera(ndc, g.camera)
    // intersect terrain mesh
    const hits = rc.intersectObjects(g.scene.children, true).filter((h) => h.object.geometry?.type === 'PlaneGeometry')
    return hits[0] ? [+hits[0].point.x.toFixed(2), +hits[0].point.y.toFixed(2), +hits[0].point.z.toFixed(2)] : null
  }, [p.x, p.y])
  await page.mouse.click(p.x, p.y)
  await page.waitForTimeout(100)
  const afterClick = await st()
  const t0 = Date.now()
  while (Date.now() - t0 < 14000) {
    const d = await page.evaluate(([x, z]) => Math.hypot(window.__WTSK__.pos.x - x, window.__WTSK__.pos.z - z), [x, z])
    if (d < 0.45) break
    if ((await page.evaluate(() => window.__WTSK__.state)) !== 'RUN') break
    await page.waitForTimeout(70)
  }
  const end = await st()
  console.log(JSON.stringify({ label, asked: [x, z], screen: [p.x, p.y], resolved, afterClickTarget: afterClick.target, endPos: end.pos, endTarget: end.target }))
  return end
}

await walk('a', -1, -5)
await walk('b', -2, -19)
await walk('c', 1, -22)
await walk('d', 1.5, -25.4)

// now step into the hazard and watch proximity
const hp = await screenOf(3.15, 0.1, -27.6)
await page.mouse.click(hp.x, hp.y)
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(100)
  const s = await st()
  if (i % 4 === 0) {
    const dz = s.hazards.map((h) => +Math.hypot(h[0] - s.pos[0], h[1] - s.pos[2]).toFixed(2))
    console.log('step', i, JSON.stringify({ pos: s.pos, target: s.target, hint: s.hint, failing: s.failing, dToHazards: dz }))
  }
  if (s.hint) { console.log('HINT OPENED at step ' + i); break }
}
console.log('final', JSON.stringify(await st()))
console.log('errors', JSON.stringify(errs))
await browser.close()