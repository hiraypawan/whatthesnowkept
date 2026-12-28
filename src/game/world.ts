import * as THREE from 'three'
import { makeGlowTexture, makeSparkTexture, seeded } from './textures'

export type Vec2 = [number, number]

export function sampleCurve(points: Vec2[], count: number): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)))
  curve.curveType = 'catmullrom'
  curve.tension = 0.5
  return curve.getPoints(count).map((p) => new THREE.Vector3(p.x, 0, p.z))
}

export function distToPath(x: number, z: number, pts: THREE.Vector3[]): number {
  let best = Infinity
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - x
    const dz = pts[i].z - z
    const d = dx * dx + dz * dz
    if (d < best) best = d
  }
  return Math.sqrt(best)
}

function noise(x: number, z: number): number {
  return (
    Math.sin(x * 0.33) * Math.cos(z * 0.24) * 0.45 +
    Math.sin(x * 0.11 + z * 0.17) * 0.55 +
    Math.sin(z * 0.55 + x * 0.08) * 0.12
  )
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export interface Lantern {
  group: THREE.Group
  light: THREE.PointLight
  mat: THREE.MeshStandardMaterial
  sprite: THREE.Sprite
  phase: number
}

export interface World {
  terrain: THREE.Mesh
  pines: THREE.InstancedMesh
  trunks: THREE.InstancedMesh
  rocks: THREE.InstancedMesh
  lanterns: Lantern[]
  cabin: THREE.Group
  cave: THREE.Group
  caveGlow: THREE.PointLight
  sparkles: THREE.Points
  snow: THREE.Points
  update: (dt: number, t: number, whiteout: number, lanternScale?: number, centerX?: number, centerZ?: number) => void
  terrainY: (x: number, z: number) => number
}


function makePineGeometry(): THREE.BufferGeometry {
  const pos: number[] = []
  const col: number[] = []
  const dark = new THREE.Color('#122c36')
  const mid = new THREE.Color('#2a525a')
  const snow = new THREE.Color('#dbe8f4')
  const tiers = 5
  const c = new THREE.Color()
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1)
    const r = 1.08 * (1 - f * 0.76)
    const h = 1.55 * (1 - f * 0.42)
    const baseY = 0.52 + f * 2.4
    const g = new THREE.ConeGeometry(r, h, 9, 3)
    g.translate(0, baseY + h / 2, 0)
    const g2 = g.toNonIndexed()
    const p = g2.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i)
      const z = p.getZ(i)
      pos.push(x, y, z)
      const frac = Math.max(0, Math.min(1, (y - baseY) / h)) // 0 skirt -> 1 tip
      c.copy(mid).lerp(dark, 0.5 * (1 - frac))
      const outward = Math.min(1, Math.hypot(x, z) / (r + 0.001))
      const snowAmt = Math.max(0, Math.min(1, (frac - 0.42) * 2.4)) * (0.45 + 0.55 * outward)
      c.lerp(snow, snowAmt * 0.92)
      col.push(c.r, c.g, c.b)
    }
    g.dispose()
    g2.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  out.computeVertexNormals()
  return out
}

function makeRockGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.62, 2)
  const p = g.attributes.position as THREE.BufferAttribute
  const col = new Float32Array(p.count * 3)
  const rock = new THREE.Color('#3a465e')
  const rockDark = new THREE.Color('#232c40')
  const snow = new THREE.Color('#dde9f5')
  const c = new THREE.Color()
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i))
    const l = v.length() || 1
    const n = Math.sin(v.x * 9.3 + v.y * 5.1) * Math.cos(v.z * 8.7) * 0.12 + Math.sin(v.y * 14.0 + v.z * 6.0) * 0.06
    const k = 1 + n / l
    v.multiplyScalar(k)
    p.setXYZ(i, v.x, v.y, v.z)
    const up = Math.max(0, Math.min(1, (v.y / (l * 1.02) - 0.35) * 2.4))
    c.copy(rock).lerp(rockDark, Math.max(0, Math.min(1, 0.5 - v.y / l)))
    c.lerp(snow, up * 0.85)
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

export function createWorld(scene: THREE.Scene, lanternPath: THREE.Vector3[], shortcutPath: THREE.Vector3[]): World {
  const allPath = [...lanternPath, ...shortcutPath]
  const downsample = allPath.filter((_, i) => i % 2 === 0)

  const terrainY = (x: number, z: number): number => {
    const d = distToPath(x, z, downsample)
    const flatten = smooth(1.6, 4.2, d)
    const valley = smooth(11, 34, Math.abs(x)) * 3.2 + smooth(-42, -62, z) * 3.4
    // keep the cabin area flat
    const cabinFlat = smooth(4, 9, Math.hypot(x, z + 40.5))
    return (noise(x, z) * 0.5 + valley) * (0.06 + 0.94 * flatten) * cabinFlat
  }

  // ---------- terrain ----------
  const W = 72
  const D = 96
  const geo = new THREE.PlaneGeometry(W, D, 152, 202)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const colors = new Float32Array(pos.count * 3)
  const cSnow = new THREE.Color('#E8F1F7')
  const cBlue = new THREE.Color('#9FB6D6')
  const cDeep = new THREE.Color('#5E7BA8')
  const tmp = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i) - 16
    pos.setZ(i, z)
    const y = terrainY(x, z)
    pos.setY(i, y)
    // color: blue in hollows, snow on crests
    const n = (noise(x * 1.4, z * 1.4) + 1) / 2
    tmp.copy(cSnow).lerp(cBlue, Math.min(1, Math.max(0, 0.35 + (0.5 - y) * 0.35)))
    tmp.lerp(cDeep, Math.max(0, Math.min(0.45, (y - 1.4) * 0.3)))
    tmp.offsetHSL(0, 0, (n - 0.5) * 0.04)
    colors[i * 3] = tmp.r
    colors[i * 3 + 1] = tmp.g
    colors[i * 3 + 2] = tmp.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const snowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
    emissive: new THREE.Color('#0c172c'),
    emissiveIntensity: 0.55,
  })
  snowMat.onBeforeCompile = (shader) => {
    // subtle snow sparkle glints in the fragment stage
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec2 sp = floor(vViewPosition.xy * 16.0);
      float g = fract(sin(dot(sp, vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor.rgb += vec3(0.6, 0.78, 0.95) * smoothstep(0.992, 1.0, g) * 0.9;
      #include <dithering_fragment>
      `,
    )
  }
  const terrain = new THREE.Mesh(geo, snowMat)
  terrain.receiveShadow = true
  terrain.name = 'terrain'
  scene.add(terrain)


  // ---------- sky dome, stars, moon ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      cTop: { value: new THREE.Color('#04070f') },
      cMid: { value: new THREE.Color('#16264a') },
      cHorizon: { value: new THREE.Color('#39547f') },
      moonDir: { value: new THREE.Vector3(14, 24, 10).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 cTop;
      uniform vec3 cMid;
      uniform vec3 cHorizon;
      uniform vec3 moonDir;
      void main() {
        float h = clamp(vDir.y * 1.15, -1.0, 1.0);
        vec3 col = mix(cHorizon, cMid, smoothstep(-0.05, 0.28, h));
        col = mix(col, cTop, smoothstep(0.22, 0.85, h));
        float md = max(dot(normalize(vDir), moonDir), 0.0);
        col += vec3(0.42, 0.55, 0.78) * pow(md, 180.0) * 2.2;
        col += vec3(0.16, 0.24, 0.40) * pow(md, 9.0) * 0.55;
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 20), skyMat)
  sky.frustumCulled = false
  scene.add(sky)

  // stars
  const starCount = 520
  const starPos = new Float32Array(starCount * 3)
  for (let i = 0; i < starCount; i++) {
    const a = Math.random() * Math.PI * 2
    const b = Math.acos(Math.random() * 0.86 + 0.1)
    const r = 175
    starPos[i * 3] = Math.sin(b) * Math.cos(a) * r
    starPos[i * 3 + 1] = Math.cos(b) * r * 0.9 + 18
    starPos[i * 3 + 2] = Math.sin(b) * Math.sin(a) * r
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  const starMat = new THREE.PointsMaterial({
    color: '#dbe9ff',
    size: 1.5,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    fog: false,
  })
  const stars = new THREE.Points(starGeo, starMat)
  stars.frustumCulled = false
  scene.add(stars)

  // moon disc
  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(6.5, 32),
    new THREE.MeshBasicMaterial({ color: '#e6f0ff', fog: false, toneMapped: false }),
  )
  moonDisc.position.set(96, 118, 62)
  moonDisc.lookAt(0, 0, 0)
  scene.add(moonDisc)
  const moonHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeGlowTexture('rgba(210,228,255,1)', 'rgba(150,190,255,0)'), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  )
  moonHalo.position.copy(moonDisc.position)
  moonHalo.scale.setScalar(95)
  scene.add(moonHalo)

  // ---------- pines (instanced, swaying) ----------
  const rng = seeded(1337)
  const treeCount = 26
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.16, 1.1, 5)
  trunkGeo.translate(0, 0.55, 0)
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#3b2f38', roughness: 0.9 })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount)
  const foliageGeo = makePineGeometry()
  const foliageMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, flatShading: true })
  const pines = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount)
  const treeData: Array<{ x: number; z: number; s: number; phase: number }> = []
  let tries = 0
  while (treeData.length < treeCount && tries < 800) {
    tries++
    const x = (rng() - 0.5) * 56
    const z = 12 - rng() * 72
    if (Math.abs(x) < 9) continue
    if (distToPath(x, z, downsample) < 4.2) continue
    if (Math.hypot(x, z + 40.5) < 6) continue
    treeData.push({ x, z, s: 0.85 + rng() * 0.9, phase: rng() * 6.28 })
  }
  const dummy = new THREE.Object3D()
  trees: for (let i = 0; i < treeCount; i++) {
    const t = treeData[i] ?? { x: 20 + i, z: -10, s: 1, phase: 0 }
    const y = terrainY(t.x, t.z) - 0.1
    dummy.position.set(t.x, y, t.z)
    dummy.rotation.set(0, rng() * 6.28, 0)
    dummy.scale.set(t.s, t.s, t.s)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
    pines.setMatrixAt(i, dummy.matrix)
  }
  trunks.castShadow = true
  pines.castShadow = true
  scene.add(trunks, pines)

  // ---------- rocks ----------
  const rockGeo = makeRockGeometry()
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true })
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 26)
  for (let i = 0; i < 26; i++) {
    let x = (rng() - 0.5) * 46
    let z = 10 - rng() * 58
    if (Math.abs(x) < 6 && z > -38 && z < 9) x += x < 0 ? -8 : 8
    dummy.position.set(x, terrainY(x, z) + 0.05, z)
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3)
    const s = 0.35 + rng() * 0.6
    dummy.scale.set(s, s * 0.6, s)
    dummy.updateMatrix()
    rocks.setMatrixAt(i, dummy.matrix)
  }
  rocks.castShadow = true
  scene.add(rocks)

  // ---------- lanterns ----------
  const glowTex = makeGlowTexture()
  const lanterns: Lantern[] = []
  const lanternIndices = [10, 22, 34]
  const postMat = new THREE.MeshStandardMaterial({ color: '#2c2620', roughness: 0.9 })
  for (let li = 0; li < lanternIndices.length; li++) {
    const p = lanternPath[Math.min(lanternPath.length - 1, lanternIndices[li])]
    const side = li % 2 === 0 ? -1 : 1
    const g = new THREE.Group()
    const ox = side * 0.7
    const oy = terrainY(p.x + ox, p.z)
    g.position.set(p.x + ox, oy, p.z)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.85, 6), postMat)
    post.position.y = 0.92
    post.castShadow = true
    g.add(post)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), postMat)
    arm.position.set(-side * 0.12, 1.82, 0)
    g.add(arm)
    const mat = new THREE.MeshStandardMaterial({
      color: '#FFB25E',
      emissive: new THREE.Color('#FFB25E'),
      emissiveIntensity: 2.2,
      roughness: 0.4,
    })
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), mat)
    lamp.position.set(-side * 0.24, 1.68, 0)
    g.add(lamp)
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: '#FFB25E', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    sprite.scale.setScalar(1.9)
    sprite.position.copy(lamp.position)
    g.add(sprite)
    const light = new THREE.PointLight('#FFB25E', 7, 9, 2)
    light.position.copy(lamp.position)
    g.add(light)
    scene.add(g)
    lanterns.push({ group: g, light, mat, sprite, phase: li * 2.1 })
  }

  // ---------- cabin ----------
  const cabin = new THREE.Group()
  cabin.position.set(0, 0, -40.5)
  const wood = new THREE.MeshStandardMaterial({ color: '#3a2c2c', roughness: 0.92 })
  const woodLight = new THREE.MeshStandardMaterial({ color: '#54403a', roughness: 0.9 })
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.3, 3.2), wood)
  body.position.y = 1.15
  body.castShadow = true
  body.receiveShadow = true
  cabin.add(body)
  // snow roof
  const roofMat = new THREE.MeshStandardMaterial({ color: '#E8F1F7', roughness: 0.8 })
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.05, 1.8, 4), roofMat)
  roof.position.y = 3.15
  roof.rotation.y = Math.PI / 4
  roof.castShadow = true
  cabin.add(roof)
  const roofBase = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.16, 3.5), roofMat)
  roofBase.position.y = 2.32
  cabin.add(roofBase)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.25, 0.1), woodLight)
  door.position.set(0, 0.64, 1.62)
  cabin.add(door)
  const winMat = new THREE.MeshStandardMaterial({
    color: '#FFB25E',
    emissive: new THREE.Color('#FFB25E'),
    emissiveIntensity: 2.6,
  })
  const winL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.08), winMat)
  winL.position.set(-1.05, 1.35, 1.62)
  cabin.add(winL)
  const winR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.08), winMat)
  winR.position.set(1.05, 1.35, 1.62)
  cabin.add(winR)
  const winGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: '#FFB25E', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  winGlow.scale.setScalar(3.4)
  winGlow.position.set(0, 1.4, 1.8)
  cabin.add(winGlow)
  const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.3, 0.42), woodLight)
  chamber.position.set(1.1, 3.1, -0.6)
  cabin.add(chamber)
  const cabinLight = new THREE.PointLight('#FFB25E', 6, 11, 2)
  cabinLight.position.set(0, 1.5, 2.3)
  cabin.add(cabinLight)
  scene.add(cabin)

  // ---------- cave mouth ----------
  const cave = new THREE.Group()
  cave.position.set(-5.2, 0, -42.6)
  const rockMat2 = new THREE.MeshStandardMaterial({ color: '#2c3a52', roughness: 0.95, flatShading: true })
  const archGeo = new THREE.TorusGeometry(1.7, 0.55, 6, 12, Math.PI)
  const arch = new THREE.Mesh(archGeo, rockMat2)
  arch.position.y = 0.1
  arch.rotation.z = 0
  arch.castShadow = true
  cave.add(arch)
  const mouthMat = new THREE.MeshBasicMaterial({ color: '#02060d' })
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.55, 20), mouthMat)
  mouth.position.set(0, 0.2, -0.05)
  cave.add(mouth)
  const caveGlow = new THREE.PointLight('#2E8B8B', 0, 12, 2)
  caveGlow.position.set(0, 1.1, 0.6)
  cave.add(caveGlow)
  const eyeGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: '#7ff5ef', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  eyeGlow.scale.setScalar(4.5)
  eyeGlow.position.set(0, 1.4, 0.7)
  eyeGlow.name = 'caveEyeGlow'
  cave.add(eyeGlow)
  scene.add(cave)

  // distant mountains silhouette
  const mountMat = new THREE.MeshBasicMaterial({ color: '#13213d', fog: true })
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(16 - i * 2, 15 + (i % 2) * 7, 5), mountMat)
    m.position.set(-30 + i * 20, 2, -66 - (i % 2) * 6)
    scene.add(m)
  }

  // ---------- sparkles on snow ----------
  const sparkCount = 460
  const sPos = new Float32Array(sparkCount * 3)
  for (let i = 0; i < sparkCount; i++) {
    const x = (rng() - 0.5) * 40
    const z = 12 - rng() * 58
    sPos[i * 3] = x
    sPos[i * 3 + 1] = terrainY(x, z) + 0.06
    sPos[i * 3 + 2] = z
  }
  const sGeo = new THREE.BufferGeometry()
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3))
  const sparkMat = new THREE.PointsMaterial({
    map: makeSparkTexture(),
    color: '#dff2ff',
    size: 0.09,
    transparent: true,
    opacity: 0.5,
    alphaTest: 0.04,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  })
  const sparkles = new THREE.Points(sGeo, sparkMat)
  scene.add(sparkles)

  // ---------- falling snow ----------
  const snowCount = 320
  const nPos = new Float32Array(snowCount * 3)
  const nSize = new Float32Array(snowCount)
  const nSpeed = new Float32Array(snowCount)
  for (let i = 0; i < snowCount; i++) {
    nPos[i * 3] = (rng() - 0.5) * 40
    nPos[i * 3 + 1] = rng() * 14
    nPos[i * 3 + 2] = 10 - rng() * 62
    nSize[i] = 0.55 + rng() * 1.15
    nSpeed[i] = 0.5 + rng() * 1.1
  }
  const nGeo = new THREE.BufferGeometry()
  nGeo.setAttribute('position', new THREE.BufferAttribute(nPos, 3))
  nGeo.setAttribute('flakeSize', new THREE.BufferAttribute(nSize, 1))
  const snowMatP = new THREE.PointsMaterial({
    map: makeSparkTexture(),
    color: '#eaf4ff',
    size: 0.1,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  })
  snowMatP.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float flakeSize;\n' + shader.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * flakeSize;')
  }
  const snow = new THREE.Points(nGeo, snowMatP)
  snow.frustumCulled = false
  scene.add(snow)

  const dummy2 = new THREE.Object3D()

  const update = (dt: number, t: number, whiteout: number, lanternScale = 1, centerX = 0, centerZ = -10): void => {
    // pine sway
    for (let i = 0; i < treeCount; i++) {
      const d = treeData[i] ?? { x: 0, z: 0, s: 1, phase: 0 }
      const sway = Math.sin(t * 0.9 + d.phase) * 0.035 + Math.sin(t * 2.1 + d.phase) * 0.012
      dummy2.position.set(d.x, terrainY(d.x, d.z) - 0.1, d.z)
      dummy2.rotation.set(sway, d.phase, sway * 0.7)
      dummy2.scale.set(d.s, d.s, d.s)
      dummy2.updateMatrix()
      pines.setMatrixAt(i, dummy2.matrix)
    }
    pines.instanceMatrix.needsUpdate = true

    // lantern flicker (lanternScale dims a variant without compounding each frame)
    const ls = Math.max(0, lanternScale)
    for (const l of lanterns) {
      const f = 0.82 + Math.sin(t * 7.3 + l.phase) * 0.1 + Math.sin(t * 13.1 + l.phase * 1.7) * 0.06
      l.light.intensity = 7 * f * ls
      l.mat.emissiveIntensity = 2.2 * f * (0.35 + 0.65 * ls)
      l.sprite.material.opacity = 0.6 * f * (0.3 + 0.7 * ls)
    }

    // snow fall
    const arr = nGeo.attributes.position.array as Float32Array
    const gust = 0.5 + 0.35 * Math.sin(t * 0.61) + 0.15 * Math.sin(t * 1.23)
    const angle = t * 0.18
    const windX = Math.cos(angle) * gust * (0.9 + whiteout * 2)
    const windZ = Math.sin(angle) * gust * (0.9 + whiteout * 2)
    for (let i = 0; i < snowCount; i++) {
      const j = i * 3
      let x = arr[j] + (windX + Math.sin(t * 1.4 + i) * 0.3) * dt
      let z = arr[j + 2] + (windZ + Math.cos(t * 1.1 + i) * 0.22) * dt
      let y = arr[j + 1] - nSpeed[i] * dt * (0.8 + gust * 0.55 + whiteout)
      if (x < centerX - 20 || x >= centerX + 20) x -= 40 * Math.floor((x - centerX + 20) / 40)
      if (z < centerZ - 23 || z >= centerZ + 23) z -= 46 * Math.floor((z - centerZ + 23) / 46)
      if (y < 0) y += 14
      arr[j] = x
      arr[j + 1] = y
      arr[j + 2] = z
    }
    nGeo.attributes.position.needsUpdate = true
    snowMatP.opacity = 0.45 + whiteout * 0.4
    snowMatP.size = 0.085 + whiteout * 0.1

    // sparkle twinkle
    sparkMat.opacity = 0.38 + Math.sin(t * 1.7) * 0.12
  }

  return { terrain, pines, trunks, rocks, lanterns, cabin, cave, caveGlow, sparkles, snow, update, terrainY }
}
