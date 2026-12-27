import fs from 'node:fs'

const P = 'src/game/nimuModel.ts'
let src = fs.readFileSync(P, 'utf8')
const crlf = src.includes('\r\n')
if (crlf) src = src.replace(/\r\n/g, '\n')

// Measured by tools/eyesweep.mjs: at 1.00x the sculpt's socket rim and the eyeball
// form TWO separate dark blobs per eye (the "double eyes"); the smallest uniform
// factor that yields exactly ONE blob per eye is 1.28x. The factor is baked into
// the geometry radii and the child offsets because blink() rewrites
// eye.scale.x/scale.y every frame, which would undo a group scale on the first blink.
const edits = [
  {
    name: 'sclera-radius',
    from: `    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.046, 26, 20), scleraMat)`,
    to: `    // Radius carries the verified 1.28x cap-the-socket factor (see comments above).
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.05888, 26, 20), scleraMat)`,
  },
  {
    name: 'pupil-radius-and-offset',
    from: `    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0316, 20, 16), pupilMat)
    pupil.scale.set(1.0, 1.10, 0.66)
    pupil.position.set(-0.0024 * side, -0.0022, 0.0152)`,
    to: `    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.040448, 20, 16), pupilMat)
    pupil.scale.set(1.0, 1.10, 0.66)
    pupil.position.set(-0.003072 * side, -0.002816, 0.019456)`,
  },
  {
    name: 'glint-radius-and-offset',
    from: `    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0112, 12, 10), glintMat)
    glint.position.set(-0.0105 * side, 0.0128, 0.0292)`,
    to: `    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.014336, 12, 10), glintMat)
    glint.position.set(-0.01344 * side, 0.016384, 0.037376)`,
  },
  {
    name: 'glint2-radius-and-offset',
    from: `    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 10, 8), glintMat)
    glint2.position.set(0.0095 * side, -0.0104, 0.0284)`,
    to: `    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.006656, 10, 8), glintMat)
    glint2.position.set(0.01216 * side, -0.013312, 0.036352)`,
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