import { chromium } from 'playwright-core'

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const URL = process.env.WTSK_URL || 'http://localhost:5175/'

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)

const info = await page.evaluate(() => {
  const g = window.__WTSK__
  const scene = g.scene
  const out = { sclera: [], pupil: [], groups: [], clones: [] }
  const v = new g.THREE.Vector3()

  // every mesh in the scene whose material is near-white or near-black and that
  // sits in the upper-front region = candidate eye part
  scene.traverse((o) => {
    if (!o.isMesh) return
    if (o.userData?.isSclera) {
      o.getWorldPosition(v)
      out.sclera.push([+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3), o.geometry.type, o.parent?.name || ''])
    }
    if (o.userData?.isPupil) {
      o.getWorldPosition(v)
      out.pupil.push([+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)])
    }
  })
  scene.traverse((o) => {
    if (o.userData?.isEye) { o.getWorldPosition(v); out.groups.push([+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]) }
  })

  // how many Nimu roots are in the scene? same geometry instance count
  const seen = new Map()
  scene.traverse((o) => {
    if (o.isMesh && /nimu|fur|face/i.test(o.name || '')) {
      seen.set(o.name || o.geometry.type, (seen.get(o.name || o.geometry.type) || 0) + 1)
    }
  })
  out.clones = [...seen.entries()]
  return out
})

console.log('sclera count', info.sclera.length)
for (const s of info.sclera) console.log('  sclera', JSON.stringify(s))
console.log('pupil count', info.pupil.length)
for (const p of info.pupil) console.log('  pupil ', JSON.stringify(p))
console.log('eye groups', info.groups.length, JSON.stringify(info.groups))
console.log('named meshes', JSON.stringify(info.clones))

await browser.close()