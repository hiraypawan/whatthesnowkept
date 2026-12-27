import fs from 'node:fs'

const P = 'src/game/nimuModel.ts'
let src = fs.readFileSync(P, 'utf8')
const crlf = src.includes('\r\n')
if (crlf) src = src.replace(/\r\n/g, '\n')

const edits = [
  {
    name: 'anchor-eyes-in-sculpt-sockets',
    from: `  // Eye height sits ~68% up the mask (mask spans y 0.737..0.943): low enough
  // to read as young/kind, high enough to clear the muzzle bulge.
  const EYE_X = 0.082
  const EYE_Y = 0.872`,
    to: `  // Measured from the live sculpt: the fur/mask already carries two recessed
  // eye sockets centred at |x| = 0.1226, y = 0.8998 (aperture ~0.10 x 0.11).
  // The procedural eyes MUST sit in those sockets. At the old 0.0855/0.876 they
  // rendered ~9px away from the socket on screen, so socket + eyeball read as
  // two overlapping circles: the "double eyes" bug.
  const EYE_X = 0.1226
  const EYE_Y = 0.8998`,
  },
  {
    name: 'sclera-caps-the-socket',
    from: `    // sclera - tall oval, deliberately oversized for cuteness
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0395, 24, 20), scleraMat)
    sclera.scale.set(1.0, 1.18, 0.72)`,
    to: `    // Sclera sized (with margin) to cap the sculpt's socket: the dark socket
    // measures ~23x27px against a 22px eyeball at 1920px wide, so the old radius
    // left a visible crescent of socket around every eye.
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.046, 26, 20), scleraMat)
    sclera.scale.set(1.02, 1.16, 0.66)`,
  },
  {
    name: 'pupil-keeps-proportion',
    from: `    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0272, 20, 16), pupilMat)
    pupil.scale.set(1.0, 1.12, 0.66)`,
    to: `    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0316, 20, 16), pupilMat)
    pupil.scale.set(1.0, 1.10, 0.66)`,
  },
  {
    name: 'blush-clears-bigger-eye',
    from: `  const cheek = frontSurface(surfaces, 0.132, 0.812)`,
    to: `  // Pushed out and down to clear the enlarged, outward-shifted eye.
  const cheek = frontSurface(surfaces, 0.152, 0.822)`,
  },
]

let ok = 0
for (const e of edits) {
  const n = src.split(e.from).length - 1
  if (n !== 1) {
    console.log(`FAIL ${e.name}: matched ${n} times`)
    continue
  }
  src = src.replace(e.from, () => e.to)
  ok++
  console.log(`ok   ${e.name}`)
}

if (ok !== edits.length) {
  console.log('\nABORTED — nothing written')
  process.exit(1)
}
fs.writeFileSync(P, src, 'utf8')
console.log(`\nwrote ${P}`)