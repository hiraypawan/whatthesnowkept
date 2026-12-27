import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
p.on('pageerror', e => console.log('pageerror', String(e)))
await p.goto('http://localhost:5173/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200)
await p.mouse.click(640, 420); await p.waitForTimeout(500)
const info = async (l) => console.log(l, JSON.stringify(await p.evaluate(() => { const g = window.__WTSK__; return { st: g.state, pos: [+g.pos.x.toFixed(2), +g.pos.z.toFixed(2)], tgt: g.target ? [+g.target.x.toFixed(2), +g.target.z.toFixed(2)] : null, hint: g.hintOpen, failing: g.failing } })))
const screenOf = (x, y, z) => p.evaluate(([x, y, z]) => window.__WTSK__.screenOf(x, y, z), [x, y, z])
const walkTo = async (x, z, timeout = 12000) => {
  const q = await screenOf(x, 0.1, z)
  await p.mouse.click(q.x, q.y)
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const d = await p.evaluate(([x, z]) => Math.hypot(window.__WTSK__.pos.x - x, window.__WTSK__.pos.z - z), [x, z])
    if (d < 0.45) return true
    if ((await p.evaluate(() => window.__WTSK__.state)) !== 'RUN') return false
    await p.waitForTimeout(60)
  }
  return false
}
console.log('w1', await walkTo(-1, -5)); await info('at -1,-5')
console.log('w2', await walkTo(-2, -19)); await info('at -2,-19')
console.log('w3', await walkTo(1, -22)); await info('at 1,-22')
console.log('w4', await walkTo(3.1, -26.4)); await info('at 3.1,-26.4')
const hp = await screenOf(3.15, 0.1, -27.6)
console.log('haz screen', hp)
await p.mouse.click(hp.x, hp.y)
await info('clicked hazard')
await p.waitForTimeout(1500)
await info('after 1.5s')
await b.close()
