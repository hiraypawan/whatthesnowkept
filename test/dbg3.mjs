import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
await p.goto('http://localhost:5173/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200)
console.log(await p.evaluate(() => { const g = window.__WTSK__; return { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, tex: g.renderer.info.memory.textures } }))
await b.close()
