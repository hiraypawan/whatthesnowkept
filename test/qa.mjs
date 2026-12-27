import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'
const OUT = './.freepi/screenshots'
const results = []
const ok = (name, pass, extra = '') => {
  results.push({ name, pass, extra })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
}

const browser = await chromium.launch({ executablePath: EXE, headless: true })

// ---------------- DESKTOP: fail path, hint, retry, worst-case timings ----------------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  ok('title shows daily variant', (await page.locator('.today-name').innerText()).length > 0, await page.locator('.today-name').innerText())

  await page.mouse.click(640, 420)
  await page.waitForTimeout(500)
  ok('tap starts RUN', (await page.evaluate(() => window.__WTSK__.state)) === 'RUN')

  const state = () => page.evaluate(() => window.__WTSK__.state)
  const screenOf = (x, y, z) => page.evaluate(([x, y, z]) => window.__WTSK__.screenOf(x, y, z), [x, y, z])
  // A projected eye-height point re-picks a ground point FURTHER from the camera
  // along the same ray, so one click lands short/long. Re-aim from the new position
  // until we are actually inside tolerance.
  const distTo = (x, z) =>
    page.evaluate(([x, z]) => Math.hypot(window.__WTSK__.pos.x - x, window.__WTSK__.pos.z - z), [x, z])
  const walkTo = async (x, z, timeout = 12000) => {
    const start = Date.now()
    for (let attempt = 0; attempt < 8; attempt++) {
      if ((await distTo(x, z)) < 0.45) return true
      if ((await state()) !== 'RUN') return false
      const p = await screenOf(x, 0.1, z)
      await page.mouse.click(p.x, p.y)
      while (Date.now() - start < timeout) {
        await page.waitForTimeout(60)
        if ((await distTo(x, z)) < 0.45) return true
        if ((await state()) !== 'RUN') return false
        if (!(await page.evaluate(() => !!window.__WTSK__.target))) break
      }
      if (Date.now() - start >= timeout) break
    }
    return (await distTo(x, z)) < 0.45
  }

  // walk into the shortcut hazard at (3.15, -27.4)
  await walkTo(-1, -5)
  await walkTo(-2, -19)
  await walkTo(1, -22)
  await walkTo(1.5, -25.4)
  const hp = await screenOf(3.15, 0.1, -27.6)
  let hintT = -1
  const t0 = Date.now()
  for (let attempt = 0; attempt < 6 && hintT < 0; attempt++) {
    await page.mouse.click(hp.x, hp.y)
    const tA = Date.now()
    while (Date.now() - tA < 5000) {
      if (await page.evaluate(() => window.__WTSK__.hintOpen)) {
        hintT = Date.now() - t0
        break
      }
      if (!(await page.evaluate(() => !!window.__WTSK__.target))) break
      await page.waitForTimeout(40)
    }
  }
  ok('hazard triggers crevasse fail + hint', hintT >= 0, `hint after ${hintT}ms`)
  await page.screenshot({ path: `${OUT}/q01-fail-hint.png` })

  const hazardsBefore = await page.evaluate(() => window.__WTSK__.hazards.map((h) => [h.x, h.z]))
  const tRetry = Date.now()
  await page.mouse.click(640, 400)
  await page.waitForTimeout(60)
  const afterRetry = await page.evaluate(() => ({ state: window.__WTSK__.state, hint: window.__WTSK__.hintOpen }))
  ok('one tap retries from hint', afterRetry.state === 'RUN' && !afterRetry.hint, `${Date.now() - tRetry}ms`)
  const hazardsAfter = await page.evaluate(() => window.__WTSK__.hazards.map((h) => [h.x, h.z]))
  ok('hazards reshuffle after fail', JSON.stringify(hazardsBefore) !== JSON.stringify(hazardsAfter))

  // walk lantern route to cabin
  await walkTo(-2, -19)
  await walkTo(-4, -23)
  await walkTo(-5, -28)
  await walkTo(-3, -34)
  await walkTo(-1, -38)
  await walkTo(0, -39.8)
  await page.waitForTimeout(300)
  ok('reaching cabin enters MEMORY', (await state()) === 'MEMORY')
  await page.waitForTimeout(4800)
  ok('memory auto-advances to ending/results', ['ENDING', 'RESULTS'].includes(await state()), await state())
  await page.waitForTimeout(4200)
  ok('ending settles on RESULTS', (await state()) === 'RESULTS', await state())
  await page.screenshot({ path: `${OUT}/q02-results-first.png` })
  const delta1 = await page.locator('.results-delta').innerText()
  ok('first clear shows first journey', /first journey/i.test(delta1), delta1)

  // retry from results, verify fast retry and PB delta on second clear
  await page.locator('.retry-btn').click()
  await page.waitForTimeout(250)
  ok('RETRY button restarts RUN', (await state()) === 'RUN')
  // second run: reach cabin faster via lantern
  await walkTo(-2, -19, 9000)
  await walkTo(-4, -23)
  await walkTo(-5, -28)
  await walkTo(-3, -34)
  await walkTo(-1, -38)
  await walkTo(0, -39.8)
  await page.waitForTimeout(300)
  const stateAtM2 = await state()
  ok('second clear enters MEMORY', stateAtM2 === 'MEMORY', stateAtM2)
  // skip memory after first view
  await page.waitForTimeout(950)
  await page.mouse.click(640, 400)
  await page.waitForTimeout(150)
  ok('memory skippable on replay', ['ENDING', 'RESULTS'].includes(await state()), await state())
  await page.waitForTimeout(4300)
  const delta2 = await page.locator('.results-delta').innerText()
  ok('second clear shows PB delta', /(new best|vs best)/i.test(delta2), delta2)
  const boardRows = await page.locator('.board-row').count()
  const mineRow = await page.locator('.board-row.mine').count()
  ok('daily leaderboard lists runs + marks player', boardRows >= 2 && mineRow === 1, `rows=${boardRows} mine=${mineRow}`)
  await page.screenshot({ path: `${OUT}/q03-results-pb.png` })
  ok('desktop console errors', errors.length === 0, JSON.stringify(errors.slice(0, 4)))
  await page.close()
}

// ---------------- MOBILE: touch input on 390x844 (20:9-ish) ----------------
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  const tLoad = Date.now()
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => !!window.__WTSK__, null, { timeout: 10000 })
  ok('mobile loads game', true, `${Date.now() - tLoad}ms`)
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/q04-mobile-title.png` })
  await page.touchscreen.tap(195, 420)
  await page.waitForTimeout(500)
  ok('mobile tap starts RUN', (await page.evaluate(() => window.__WTSK__.state)) === 'RUN')

  const screenOf = (x, y, z) => page.evaluate(([x, y, z]) => window.__WTSK__.screenOf(x, y, z), [x, y, z])
  const state = () => page.evaluate(() => window.__WTSK__.state)
  // dig the first mound with touch drags
  const m = await screenOf(0, 0.3, 5.2)
  for (let pass = 0; pass < 2; pass++) {
    await page.touchscreen.tap(m.x, m.y)
    await page.waitForTimeout(80)
  }
  await page.waitForTimeout(400)
  const moundDone = await page.evaluate(() => window.__WTSK__.mounds[0].done)
  ok('mobile digs first mound', moundDone)
  await page.screenshot({ path: `${OUT}/q05-mobile-run.png` })

  // walk with taps to the split
  const distTo = (x, z) =>
    page.evaluate(([x, z]) => Math.hypot(window.__WTSK__.pos.x - x, window.__WTSK__.pos.z - z), [x, z])
  const curPos = () => page.evaluate(() => ({ x: window.__WTSK__.pos.x, z: window.__WTSK__.pos.z }))
  // Taps are raycast onto the GROUND, so the hit always lands further along the ray
  // than the projected point (and can sail ~2m past the waypoint). Aim at a fraction
  // of the remaining distance so the real hit stays short of the goal, and fall back
  // to a point in front of the camera if the projection leaves the 390px viewport.
  const walkTo = async (x, z, timeout = 16000) => {
    const start = Date.now()
    for (let attempt = 0; attempt < 16; attempt++) {
      if ((await distTo(x, z)) < 0.5) return true
      if ((await state()) !== 'RUN') return false
      const p = await curPos()
      const d = Math.hypot(x - p.x, z - p.z)
      const k = Math.min(d * 0.45, 3) / Math.max(d, 0.001)
      let aim = await screenOf(p.x + (x - p.x) * k, 0.1, p.z + (z - p.z) * k)
      if (aim.x < 4 || aim.x > 386 || aim.y < 4 || aim.y > 840) {
        const f = await page.evaluate(() => {
          const g = window.__WTSK__
          return { x: g.pos.x + Math.sin(g.camYaw) * 2.5, z: g.pos.z - Math.cos(g.camYaw) * 2.5 }
        })
        aim = await screenOf(f.x, 0.1, f.z)
        if (aim.x < 4 || aim.x > 386 || aim.y < 4 || aim.y > 840) break
      }
      const before = p
      await page.touchscreen.tap(aim.x, aim.y)
      const tA = Date.now()
      while (Date.now() - tA < 7000) {
        await page.waitForTimeout(80)
        if ((await distTo(x, z)) < 0.5) return true
        if ((await state()) !== 'RUN') return false
        if (!(await page.evaluate(() => !!window.__WTSK__.target))) break
      }
      const after = await curPos()
      if (Math.hypot(after.x - before.x, after.z - before.z) < 0.06 && Math.hypot(x - after.x, z - after.z) > 0.5) break
      if (Date.now() - start > timeout) break
    }
    return (await distTo(x, z)) < 0.5
  }
  await walkTo(-1, -5)
  await walkTo(-2, -19)
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${OUT}/q06-mobile-split.png` })
  const mpos = await page.evaluate(() => ({ ...window.__WTSK__.pos }))
  ok(
    'mobile reaches split',
    Math.hypot(mpos.x + 2, mpos.z + 19) < 0.9,
    `pos=(${mpos.x.toFixed(2)}, ${mpos.z.toFixed(2)})`,
  )
  ok('mobile console errors', errors.length === 0, JSON.stringify(errors.slice(0, 4)))
  await ctx.close()
}

await browser.close()
const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
