import fs from 'node:fs'

const P = 'src/game/nimuModel.ts'
let s = fs.readFileSync(P, 'utf8')
const before = s.length
let n = 0

function rep(from, to, label) {
  if (!s.includes(from)) {
    console.error('MISS: ' + label)
    process.exitCode = 1
    return
  }
  const c = s.split(from).length - 1
  s = s.split(from).join(to)
  n += c
  console.log(`ok  ${label}  x${c}`)
}

// A) frontSurface accepts several sculpt parts and returns the OUTERMOST hit,
//    so an eye can never be buried behind the fur shell.
rep(
  `function frontSurface(\n  target: THREE.Object3D,\n  x: number,\n  y: number,\n): { point: THREE.Vector3; normal: THREE.Vector3 } | null {\n  target.updateMatrixWorld(true)\n  const meshes: THREE.Mesh[] = []\n  target.traverse((o) => {\n    const m = o as THREE.Mesh\n    if (m.isMesh) meshes.push(m)\n  })`,
  `function frontSurface(\n  targets: THREE.Object3D[],\n  x: number,\n  y: number,\n): { point: THREE.Vector3; normal: THREE.Vector3 } | null {\n  const meshes: THREE.Mesh[] = []\n  for (const t of targets) {\n    t.updateMatrixWorld(true)\n    t.traverse((o) => {\n      const m = o as THREE.Mesh\n      if (m.isMesh) meshes.push(m)\n    })\n  }`,
  'frontSurface multi-target',
)

rep(
  'function buildCuteFace(faceObj: THREE.Object3D):',
  'function buildCuteFace(furObj: THREE.Object3D, faceObj: THREE.Object3D):',
  'buildCuteFace signature',
)

// B) measured anchors, narrower stance, higher on the mask
rep(
  `  const EYE_X = 0.115\n  const EYE_Y = 0.868\n  const anchor = frontSurface(faceObj, EYE_X, EYE_Y)\n  const eyePoint = anchor ? anchor.point : new THREE.Vector3(EYE_X, EYE_Y, 0.3648)\n  const eyeNormal = anchor ? anchor.normal : new THREE.Vector3(0, 0, 1)\n  // blush anchors lower and wider on the cheek, also measured\n  const cheek = frontSurface(faceObj, 0.135, 0.815)`,
  `  const EYE_X = 0.082\n  const EYE_Y = 0.872\n  const surfaces = [furObj, faceObj]\n  const anchor = frontSurface(surfaces, EYE_X, EYE_Y)\n  const eyePoint = anchor ? anchor.point : new THREE.Vector3(EYE_X, EYE_Y, 0.385)\n  const eyeNormal = anchor ? anchor.normal : new THREE.Vector3(0, 0, 1)\n  // blush anchors lower and wider on the cheek, also measured\n  const cheek = frontSurface(surfaces, 0.132, 0.812)`,
  'anchors',
)

// C) smaller, better-proportioned eye
rep(
  '    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.057, 22, 18), scleraMat)\n    sclera.scale.set(1.0, 1.16, 0.74)',
  '    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0395, 24, 20), scleraMat)\n    sclera.scale.set(1.0, 1.18, 0.72)',
  'sclera size',
)
rep(
  '    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0405, 20, 16), pupilMat)\n    pupil.scale.set(1.0, 1.1, 0.62)\n    pupil.position.set(-0.0035 * side, -0.003, 0.0225)',
  '    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0272, 20, 16), pupilMat)\n    pupil.scale.set(1.0, 1.12, 0.66)\n    pupil.position.set(-0.0024 * side, -0.0022, 0.0152)',
  'pupil size',
)
rep(
  '    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 12, 10), glintMat)\n    glint.position.set(-0.016 * side, 0.019, 0.042)',
  '    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0112, 12, 10), glintMat)\n    glint.position.set(-0.0105 * side, 0.0128, 0.0292)',
  'glint 1',
)
rep(
  '    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 10, 8), glintMat)\n    glint2.position.set(0.014 * side, -0.016, 0.041)',
  '    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 10, 8), glintMat)\n    glint2.position.set(0.0095 * side, -0.0104, 0.0284)',
  'glint 2',
)
rep(
  '    const b = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 10), blushMat)',
  '    const b = new THREE.Mesh(new THREE.SphereGeometry(0.0335, 14, 10), blushMat)',
  'blush size',
)
rep(
  'eye.position.set(Math.abs(eyePoint.x) * side, eyePoint.y, eyePoint.z).addScaledVector(nrm, 0.004)',
  'eye.position.set(Math.abs(eyePoint.x) * side, eyePoint.y, eyePoint.z).addScaledVector(nrm, 0.0075)',
  'eye standoff',
)
rep('  const cuteFace = buildCuteFace(face)', '  const cuteFace = buildCuteFace(fur, face)', 'call site')

fs.writeFileSync(P, s, 'utf8')
console.log(`\nreplacements=${n} bytes ${before} -> ${s.length}`)