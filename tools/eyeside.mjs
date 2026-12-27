import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5173/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 800, height: 800 } })
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3500)
await page.mouse.click(400, 300)
await page.waitForTimeout(1500)

const out = await page.evaluate(async () => {
  const g = window.__WTSK__
  const THREE = g.THREE
  const scene = g.scene
  const camera = g.camera
  const eyes = []
  scene.traverse((o) => { if (o.userData?.isSclera) eyes.push(o) })

  const test = async (yaw) => {
    g.debugFaceCamera(yaw, 0.55)
    await new Promise((r) => setTimeout(r, 260))
    const ray = new THREE.Raycaster()
    ray.camera = camera
    let visible = 0
    const detail = []
    for (const m of eyes) {
      const wp = new THREE.Vector3()
      m.getWorldPosition(wp)
      const dir = wp.clone().sub(camera.position).normalize()
      ray.set(camera.position, dir)
      const hits = ray.intersectObjects(scene.children, true).filter((h) => h.object.visible)
      const first = hits[0]
      const ok = first && first.object === m
      if (ok) visible++
      detail.push(ok ? 'VISIBLE' : 'occluded-by:' + (first ? first.object.name || first.object.type : 'none'))
    }
    return { yaw, visible, total: eyes.length, detail, camPos: camera.position.toArray().map((v) => +v.toFixed(2)) }
  }

  const front = await test(0)
  const back = await test(Math.PI)
  return {
    facing: +g.facing?.toFixed?.(3),
    eyeWorldZ: eyes.map((e) => +e.getWorldPosition(new THREE.Vector3()).z.toFixed(3)),
    front,
    back,
  }
})
console.log(JSON.stringify(out, null, 2))
await browser.close()