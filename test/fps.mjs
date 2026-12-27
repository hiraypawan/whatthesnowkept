import { chromium } from 'playwright-core'
for (const args of [[], ['--ignore-gpu-blocklist','--use-angle=d3d11'], ['--use-angle=swiftshader','--enable-unsafe-swiftshader']]) {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const fps = await page.evaluate(() => new Promise(res => { let n=0; const t0=performance.now(); const f=()=>{n++; if(performance.now()-t0<1500) requestAnimationFrame(f); else res(n/1.5)}; requestAnimationFrame(f) }))
  console.log(JSON.stringify(args), 'fps:', fps.toFixed(1))
  await browser.close()
}
