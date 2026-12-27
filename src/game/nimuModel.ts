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
    furMat.dispose()
    tailMat.dispose()
    scarfMat.dispose()
    bagMat.dispose()
    faceMat.dispose()
  }

  return { root, tail: tailPivot, scarfTail: scarfTailPivot, dispose }
}
