import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'

/**
 * Loads the SDF-sculpted Nimu meshes (see tools/sculpt_nimu.py) and rigs them:
 * root -> tail (pivot at tail root), scarf tail (pivot at knot), plus body pivot.
 * Materials are PBR; the fur coat (belly/back/rosettes/paws) is a procedural
 * fragment-shader pattern so the OBJ files stay small and the spots are crisp.
 */

export interface NimuModel {
  root: THREE.Group
  tail: THREE.Group
  scarfTail: THREE.Group
  eyes: THREE.Group[]
  blink: (t: number, energy: number) => void
  dispose: () => void
}

const FUR_COAT = /* glsl */ `
  varying vec3 vNimuPos;
  varying vec3 vNimuNrm;

  float nmHash(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  }
  float nmNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = mix(mix(nmHash(i), nmHash(i + vec3(1.0, 0.0, 0.0)), f.x),
                  mix(nmHash(i + vec3(0.0, 1.0, 0.0)), nmHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
    float b = mix(mix(nmHash(i + vec3(0.0, 0.0, 1.0)), nmHash(i + vec3(1.0, 0.0, 1.0)), f.x),
                  mix(nmHash(i + vec3(0.0, 1.0, 1.0)), nmHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
    return mix(a, b, f.z);
  }
`

function furMaterial(spotScale: number): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0,
    sheen: 0.75,
    sheenColor: new THREE.Color('#dbe9ff'),
    sheenRoughness: 0.55,
    envMapIntensity: 0.5,
  })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNimuPos;\nvarying vec3 vNimuNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNimuPos = position;\nvNimuNrm = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FUR_COAT}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec3 P = vNimuPos;
          vec3 N = normalize(vNimuNrm);
          float up = clamp(N.y * 0.9 - N.z * 0.35 + 0.25, 0.0, 1.0);
          vec3 white = vec3(0.925, 0.955, 0.985);
          vec3 back = vec3(0.735, 0.800, 0.885);
          vec3 spot = vec3(0.400, 0.465, 0.575);
          vec3 paw = vec3(0.560, 0.640, 0.750);
          vec3 col = mix(white, back, up);

          float n = nmNoise(P * 12.0 * ${spotScale.toFixed(2)} + 3.1) * 0.58
                  + nmNoise(P * 24.0 * ${spotScale.toFixed(2)}) * 0.28
                  + nmNoise(P * 47.0 * ${spotScale.toFixed(2)}) * 0.14;
          float ring = abs(n - 0.5);
          float rosette = exp(-(ring * ring) / 0.0009) * clamp(up * 1.7 - 0.18, 0.0, 1.0);
          rosette *= step(0.14, P.y);
          col = mix(col, spot, rosette * 0.88);

          float leg = clamp((0.17 - P.y) / 0.12, 0.0, 1.0);
          col = mix(col, paw, leg * 0.6);

          float mz = clamp(1.0 - length(vec2(P.y - 0.80, (P.z - 0.33) * 1.5)) / 0.16, 0.0, 1.0);
          col = mix(col, white, mz * 0.92);

          diffuseColor.rgb *= col;
        }`,
      )
  }
  mat.customProgramCacheKey = () => `nimu-fur-${spotScale}`
  return mat
}

function loadPart(loader: OBJLoader, url: string): Promise<THREE.Object3D> {
  return loader.loadAsync(url)
}

/**
 * Big, glossy cartoon eyes + blush, built to sit proud of the sculpted mask
 * (face bounds: x +/-0.172, y 0.737-0.943, z <= 0.452 in sculpt space).
 * Cuteness comes from: oversized sclera, tall oval shape, one dominant
 * catchlight up-inward (the classic "looking at you" glint), a second micro
 * glint, and dilated pupils that widen when she runs.
 */
/**
 * Find the outermost front-facing point of the sculpt at (x, y) by casting a
 * ray along -z. This is what makes the eyes self-correcting: they are placed
 * on the real surface, so they can never float in front of the face or sink
 * inside it, no matter how the sculpt is re-exported.
 */
function frontSurface(
  targets: THREE.Object3D[],
  x: number,
  y: number,
): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
  const meshes: THREE.Mesh[] = []
  for (const t of targets) {
    t.updateMatrixWorld(true)
    t.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) meshes.push(m)
    })
  }
  if (meshes.length === 0) return null
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 4), new THREE.Vector3(0, 0, -1))
  const hits = ray.intersectObjects(meshes, false)
  for (const h of hits) {
    if (!h.face) continue
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld)
    if (n.z < 0) n.negate()
    return { point: h.point.clone(), normal: n }
  }
  return null
}

function buildCuteFace(furObj: THREE.Object3D, faceObj: THREE.Object3D): { group: THREE.Group; eyes: THREE.Group[]; blush: THREE.Mesh[] } {
  const group = new THREE.Group()
  const eyes: THREE.Group[] = []
  const blush: THREE.Mesh[] = []

  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: '#FFFCF6',
    roughness: 0.12,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    emissive: new THREE.Color('#3a4d6d'),
    emissiveIntensity: 0.16,
  })
  const pupilMat = new THREE.MeshPhysicalMaterial({
    color: '#0a0e15',
    roughness: 0.05,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
  })
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
  const blushMat = new THREE.MeshBasicMaterial({
    color: '#ff8fa8',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  })

  // Measured from the live sculpt: the fur/mask already carries two recessed
  // eye sockets centred at |x| = 0.1226, y = 0.8998 (aperture ~0.10 x 0.11).
  // The procedural eyes MUST sit in those sockets. At the old 0.0855/0.876 they
  // rendered ~9px away from the socket on screen, so socket + eyeball read as
  // two overlapping circles: the "double eyes" bug.
  const EYE_X = 0.1226
  const EYE_Y = 0.8998
  const surfaces = [furObj, faceObj]
  const anchor = frontSurface(surfaces, EYE_X, EYE_Y)
  const eyePoint = anchor ? anchor.point : new THREE.Vector3(EYE_X, EYE_Y, 0.385)
  const eyeNormal = anchor ? anchor.normal : new THREE.Vector3(0, 0, 1)
  // blush anchors lower and wider on the cheek, also measured
  // Pushed out and down to clear the enlarged, outward-shifted eye.
  const cheek = frontSurface(surfaces, 0.152, 0.822)

  for (const side of [-1, 1]) {
    const eye = new THREE.Group()
    // mirrored from the measured +x anchor so the face stays perfectly symmetric
    const nrm = new THREE.Vector3(Math.abs(eyeNormal.x) * side, eyeNormal.y, eyeNormal.z).normalize()
    eye.position.set(Math.abs(eyePoint.x) * side, eyePoint.y, eyePoint.z).addScaledVector(nrm, 0.0075)
    // point the eyeball down the surface normal (they converge on the camera)
    eye.lookAt(eye.position.clone().add(nrm))

    // Sclera sized (with margin) to cap the sculpt's socket: the dark socket
    // measures ~23x27px against a 22px eyeball at 1920px wide, so the old radius
    // left a visible crescent of socket around every eye.
    // Radius carries the verified 1.28x cap-the-socket factor (see comments above).
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.05888, 26, 20), scleraMat)
    sclera.scale.set(1.02, 1.16, 0.66)
    eye.add(sclera)

    // pupil - large, fills most of the eye (big pupils read as friendly)
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.040448, 20, 16), pupilMat)
    pupil.scale.set(1.0, 1.10, 0.66)
    pupil.position.set(-0.003072 * side, -0.002816, 0.019456)
    eye.add(pupil)

    // dominant catchlight, offset up-inward so she looks at the camera
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.014336, 12, 10), glintMat)
    glint.position.set(-0.01344 * side, 0.016384, 0.037376)
    eye.add(glint)

    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.006656, 10, 8), glintMat)
    glint2.position.set(0.01216 * side, -0.013312, 0.036352)
    eye.add(glint2)

    eye.userData.pupil = pupil
    eye.userData.side = side
    eye.userData.isEye = true
    sclera.userData.isSclera = true
    pupil.userData.isPupil = true
    eyes.push(eye)
    group.add(eye)

    const b = new THREE.Mesh(new THREE.SphereGeometry(0.0335, 14, 10), blushMat)
    b.scale.set(1, 0.62, 0.34)
    if (cheek) {
      const bn = new THREE.Vector3(Math.abs(cheek.normal.x) * side, cheek.normal.y, cheek.normal.z).normalize()
      b.position.set(Math.abs(cheek.point.x) * side, cheek.point.y, cheek.point.z).addScaledVector(bn, 0.002)
      b.lookAt(b.position.clone().add(bn))
    } else {
      b.position.set(0.135 * side, 0.815, 0.396)
    }
    blush.push(b)
    group.add(b)
  }

  return { group, eyes, blush }
}

export async function loadNimuModel(base = './models/'): Promise<NimuModel> {
  const loader = new OBJLoader()
  const [fur, tail, scarf, scarfTail, bag, face] = await Promise.all([
    loadPart(loader, `${base}nimu_fur.obj`),
    loadPart(loader, `${base}nimu_tail.obj`),
    loadPart(loader, `${base}nimu_scarf.obj`),
    loadPart(loader, `${base}nimu_scarftail.obj`),
    loadPart(loader, `${base}nimu_bag.obj`),
    loadPart(loader, `${base}nimu_face.obj`),
  ])

  const furMat = furMaterial(1.0)
  const tailMat = furMaterial(1.0)
  const scarfMat = new THREE.MeshPhysicalMaterial({
    color: '#ffb25e',
    emissive: new THREE.Color('#ff8a2a'),
    emissiveIntensity: 0.42,
    roughness: 0.78,
    sheen: 0.6,
    sheenColor: new THREE.Color('#ffd9a8'),
  })
  const bagMat = new THREE.MeshStandardMaterial({ color: '#6b4526', roughness: 0.72, metalness: 0.04 })
  const faceMat = new THREE.MeshPhysicalMaterial({
    color: '#0d1016',
    roughness: 0.08,
    metalness: 0.0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  })

  const prep = (obj: THREE.Object3D, mat: THREE.Material, shadow = true) => {
    obj.traverse((o) => {
      const m = o as THREE.Mesh
      if ((m as THREE.Mesh).isMesh) {
        m.material = mat
        m.castShadow = shadow
        m.receiveShadow = false
        m.frustumCulled = false
      }
    })
  }
  prep(fur, furMat)
  prep(tail, tailMat)
  prep(scarf, scarfMat)
  prep(scarfTail, scarfMat)
  prep(bag, bagMat)
  prep(face, faceMat, false)

  const root = new THREE.Group()
  root.add(fur, bag, face)

  // cute eyes on top of the sculpted mask
  const cuteFace = buildCuteFace(fur, face)
  root.add(cuteFace.group)

  // blink: lidless squash on Y so the sclera collapses to a happy line
  let blinkClock = 0
  let nextBlink = 2.2
  let blinkT = -1
  const blink = (t: number, energy: number): void => {
    // energy 0..1 -> faster, shallower blinks while running (bright-eyed)
    if (blinkT < 0) {
      blinkClock += 1 / 60
      if (blinkClock > nextBlink) {
        blinkT = 0
        blinkClock = 0
        nextBlink = 1.7 + Math.random() * 3.1 - energy * 0.7
      }
    } else {
      blinkT += 1 / 60
      if (blinkT > 0.13) blinkT = -1
    }

    const close = blinkT < 0 ? 0 : Math.sin((blinkT / 0.13) * Math.PI)
    for (const eye of cuteFace.eyes) {
      const open = 1 - close * (energy > 0.4 ? 0.94 : 1)
      eye.scale.y = Math.max(0.06, open)
      eye.scale.x = 1 + close * 0.1
      const pupil = eye.userData.pupil as THREE.Mesh
      // pupils dilate a touch when running fast (excitement)
      pupil.scale.x = 1 + energy * 0.1
      pupil.scale.y = 1.1 + energy * 0.12
    }
    // blush intensifies with effort
    for (const b of cuteFace.blush) (b.material as THREE.MeshBasicMaterial).opacity = 0.36 + energy * 0.2
  }

  // tail pivots at its root so it can sway
  const tailPivot = new THREE.Group()
  tailPivot.position.set(0, 0.315, -0.2)
  tail.position.set(-0.0, -0.315, 0.2)
  tailPivot.add(tail)
  root.add(tailPivot)

  // scarf + its hanging tail, pivoting at the knot
  root.add(scarf)
  const scarfTailPivot = new THREE.Group()
  scarfTailPivot.position.set(0.155, 0.64, -0.165)
  scarfTail.position.set(-0.155, -0.64, 0.165)
  scarfTailPivot.add(scarfTail)
  root.add(scarfTailPivot)

  // scarf sits a hair higher than the sculpt so it wraps the neck cleanly
  scarf.position.y = 0.012

  const dispose = () => {
    for (const o of [fur, tail, scarf, scarfTail, bag, face]) {
      o.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh) m.geometry.dispose()
      })
    }
    cuteFace.group.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) m.geometry.dispose()
    })
    furMat.dispose()
    tailMat.dispose()
    scarfMat.dispose()
    bagMat.dispose()
    faceMat.dispose()
  }

  return { root, tail: tailPivot, scarfTail: scarfTailPivot, eyes: cuteFace.eyes, blink, dispose }
}
