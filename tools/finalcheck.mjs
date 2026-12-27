import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
await page.screenshot({ path: '.freepi/screenshots/final-title.png' })

await page.keyboard.press('Space')
await page.waitForTimeout(500)

const sample = () =>
  page.evaluate(() => {
    const g = window.__WTSK__
    const gx = g.nimu.group.position.x
    const gy = g.nimu.group.position.y
    const gz = g.nimu.group.position.z
    const t = g.world.terrainY(gx, gz)
    return {
      pos: [+gx.toFixed(2), +gy.toFixed(2), +gz.toFixed(2)],
      terrainY: +t.toFixed(2),
      gap: +(gy - t).toFixed(3),
      airborne: g.airborne,
      state: g.state,
    }
  })

const rows = []
rows.push({ step: 'start', ...(await sample()) })

await page.keyboard.down('w')
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(450)
  rows.push({ step: 'w' + i, ...(await sample()) })
}
await page.keyboard.up('w')

await page.keyboard.down('w')
await page.keyboard.press('Space')
for (let i = 0; i < 4; i++) {
  await page.waitForTimeout(120)
  rows.push({ step: 'jump' + i, ...(await sample()) })
}
await page.keyboard.up('w')
await page.waitForTimeout(900)
rows.push({ step: 'landed', ...(await sample()) })

for (const r of rows) {
  console.log(
    `${r.step.padEnd(7)} pos=(${r.pos[0]},${r.pos[1]},${r.pos[2]}) terrainY=${r.terrainY} gap=${r.gap} air=${r.airborne}`,
  )
}

const grounded = rows.filter((r) => !r.airborne && r.state === 'RUN')
const worstGap = Math.max(...grounded.map((r) => Math.abs(r.gap)))
console.log('\ngrounded samples:', grounded.length, 'max |gap| =', worstGap.toFixed(3))
console.log('verdict:', worstGap <= 0.06 ? 'ON TERRAIN (bob/sink only)' : 'FLOATING OR SUNK')
console.log('errors:', JSON.stringify(errs))

await page.screenshot({ path: '.freepi/screenshots/final-run.png' })
await browser.close()