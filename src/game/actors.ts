import * as THREE from 'three'
import { makeGlowTexture } from './textures'
import { loadNimuModel, type NimuModel } from './nimuModel'

export interface Nimu {
  group: THREE.Group
  update: (dt: number, speed01: number, turnRate: number, t: number, frozen: boolean, digging?: number) => void
  tumble: (t: number) => void
  dispose: () => void
}

export function createNimu(): Nimu {
  const group = new THREE.Group()
  const bodyPivot = new THREE.Group()
  group.add(bodyPivot)

  const fur = new THREE.MeshStandardMaterial({ color: '#E6EEF7', roughness: 0.72 })
  const furDark = new THREE.MeshStandardMaterial({ color: '#C6D4E6', roughness: 0.78 })
  const amber = new THREE.MeshStandardMaterial({ color: '#FFB25E', emissive: new THREE.Color('#FFB25E'), emissiveIntensity: 0.55, roughness: 0.6 })
  const dark = new THREE.MeshStandardMaterial({ color: '#141a26', roughness: 0.4 })

  // ---- primitive fallback (visible for the first frames / if the OBJ load fails) ----
  const placeholder = new THREE.Group()
  bodyPivot.add(placeholder)

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), fur)
  body.scale.set(1, 0.88, 1.05)
  body.position.y = 0.43
  body.castShadow = true
  placeholder.add(body)

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), furDark)
  belly.scale.set(0.85, 0.8, 0.55)
  belly.position.set(0, 0.36, 0.26)
  placeholder.add(belly)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), fur)
  head.position.set(0, 0.82, 0.1)
  head.castShadow = true
  placeholder.add(head)

  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 6), fur)
  earL.position.set(-0.17, 1.08, 0.06)
  earL.rotation.z = 0.25
  placeholder.add(earL)
  const earR = earL.clone()
  earR.position.x = 0.17
  earR.rotation.z = -0.25
  placeholder.add(earR)

  const eyeGeo = new THREE.SphereGeometry(0.045, 8, 8)
  const eyeL = new THREE.Mesh(eyeGeo, dark)
  eyeL.position.set(-0.11, 0.85, 0.36)
  placeholder.add(eyeL)
  const eyeR = eyeL.clone()
  eyeR.position.x = 0.11
  placeholder.add(eyeR)

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), dark)
  nose.position.set(0, 0.76, 0.4)
  placeholder.add(nose)

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.065, 8, 16), amber)
  scarf.rotation.x = Math.PI / 2
  scarf.position.set(0, 0.63, 0.08)
  placeholder.add(scarf)
  const scarfTailFallback = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.05), amber)
  scarfTailFallback.position.set(0.16, 0.47, -0.16)
  scarfTailFallback.rotation.z = -0.2
  placeholder.add(scarfTailFallback)

  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.18), new THREE.MeshStandardMaterial({ color: '#7a4f2c', roughness: 0.85 }))
  bag.position.set(0, 0.46, -0.4)
  bag.castShadow = true
  placeholder.add(bag)

  const footGeo = new THREE.SphereGeometry(0.1, 8, 6)
  const footL = new THREE.Mesh(footGeo, furDark)
  footL.scale.set(1, 0.55, 1.35)
  footL.position.set(-0.18, 0.07, 0.04)
  placeholder.add(footL)
  const footR = footL.clone()
  footR.position.x = 0.18
  placeholder.add(footR)

  // ---- visible paws for walk cycle (sit under the group so they stay grounded) ----
  const pawMat = new THREE.MeshStandardMaterial({ color: '#cfdcec', roughness: 0.8 })
  const pawGeo = new THREE.SphereGeometry(0.09, 8, 6)
  const pawL = new THREE.Mesh(pawGeo, pawMat)
  pawL.scale.set(0.95, 0.55, 1.5)
  const pawR = new THREE.Mesh(pawGeo, pawMat)
  pawR.scale.set(0.95, 0.55, 1.5)
  pawL.castShadow = true
  pawR.castShadow = true
  pawL.visible = false
  pawR.visible = false
  group.add(pawL, pawR)

  // soft warm contact glow so Nimu reads against the snow at night
  const rimGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlowTexture('rgba(255,190,120,0.55)', 'rgba(255,178,94,0)'),
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  rimGlow.scale.setScalar(1.7)
  rimGlow.position.set(0, 0.45, 0)
  group.add(rimGlow)

  // ---- sculpted model swap (tools/sculpt_nimu.py -> public/models/*.obj) ----
  let model: NimuModel | null = null
  let cancelled = false
  loadNimuModel()
    .then((m) => {
      if (cancelled) {
        m.dispose()
        return
      }
      model = m
      bodyPivot.remove(placeholder)
      placeholder.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh) mesh.geometry.dispose()
      })
      fur.dispose()
      furDark.dispose()
      amber.dispose()
      dark.dispose()
      bodyPivot.add(m.root)
      pawL.visible = true
      pawR.visible = true
    })
    .catch((err) => {
      console.warn('[nimu] sculpted model unavailable, keeping primitive build:', err)
    })

  // spring helpers for juicy motion
  let lean = 0
  let digSquash = 0
  let squashVel = 0
  let idleBlink = 0
  let breathe = 0

  const update = (dt: number, speed01: number, turnRate: number, t: number, frozen: boolean, digging = 0): void => {
    if (frozen) {
      rimGlow.material.opacity = 0.3
      return
    }
    // turning lean + speed lean, critically-damped feel
    const targetLean = Math.max(-0.45, Math.min(0.45, turnRate * 0.24))
    lean += (targetLean - lean) * Math.min(1, dt * 10)
    bodyPivot.rotation.z = -lean
    bodyPivot.rotation.x = speed01 * 0.14 + digging * 0.28

    // dig squash spring: quick push down, bounce back
    digSquash += (digging - digSquash) * Math.min(1, dt * 14)
    squashVel += (Math.sin(t * 12) * 0.05 * speed01 - squashVel) * Math.min(1, dt * 6)

    // walk hop (fast bouncy gait) + idle breathing
    const gait = t * 13
    const walkHop = Math.abs(Math.sin(gait)) * 0.11 * speed01
    breathe = Math.sin(t * 1.9) * 0.014
    const hop = walkHop + breathe - digSquash * 0.16
    bodyPivot.position.y = hop

    const squash = 1 + Math.sin(gait) * 0.05 * speed01 + squashVel + digSquash * 0.22
    bodyPivot.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))

    // side-to-side waddle while running
    bodyPivot.position.x = Math.sin(gait * 0.5) * 0.035 * speed01

    if (model) {
      model.tail.rotation.x = Math.sin(t * 5.4) * 0.2 * (0.35 + speed01 * 1.1)
      model.tail.rotation.z = Math.sin(t * 3.2) * 0.14 * (0.3 + speed01 * 0.9)
      model.scarfTail.rotation.x = -0.05 + Math.sin(t * 6.6) * 0.4 * (0.25 + speed01) + speed01 * 0.34
      model.scarfTail.rotation.z = Math.sin(t * 4.9) * 0.2 * speed01
      // face: blink + pupil dilation keyed to run energy
      model.blink(t, Math.max(speed01, digging * 0.6))
    } else {
      footL.position.z = 0.04 + Math.sin(gait) * 0.11 * speed01
      footR.position.z = 0.04 - Math.sin(gait) * 0.11 * speed01
      scarfTailFallback.rotation.x = Math.sin(t * 6) * 0.25 * speed01
    }

    // paw shuffle: alternate stride in front of the body
    const stride = Math.sin(gait) * 0.16 * speed01
    const lift = Math.max(0, Math.sin(gait)) * 0.05 * speed01
    pawL.position.set(-0.17, 0.055 + lift, 0.12 + stride)
    pawR.position.set(0.17, 0.055 + Math.max(0, -Math.sin(gait)) * 0.05 * speed01, 0.12 - stride)
    pawL.rotation.x = -stride * 0.8
    pawR.rotation.x = stride * 0.8

    // idle: occasional blink-like head dip
    idleBlink += dt
    if (idleBlink > 2.6) idleBlink = 0
    const dip = idleBlink < 0.16 && speed01 < 0.05 ? -0.05 : 0
    bodyPivot.position.y += dip

    // contact glow pulses softly, brighter when running
    rimGlow.material.opacity = 0.22 + speed01 * 0.18 + Math.sin(t * 2.4) * 0.04
  }

  const tumble = (t: number): void => {
    // 0.4s tumble: spin, drop, shrink
    const p = Math.min(1, t / 0.4)
    bodyPivot.rotation.x = p * Math.PI * 2.2
    bodyPivot.rotation.z = p * 0.8
    bodyPivot.position.y = -p * 0.6
    bodyPivot.scale.setScalar(1 - p * 0.45)
    rimGlow.material.opacity = Math.max(0, 0.4 * (1 - p))
    pawL.visible = false
    pawR.visible = false
  }

  const dispose = (): void => {
    cancelled = true
    if (model) {
      model.dispose()
      model = null
    }
    rimGlow.material.dispose()
    pawMat.dispose()
    pawGeo.dispose()
  }

  return { group, update, tumble, dispose }
}

export interface ChildSilhouette {
  group: THREE.Group
  update: (t: number, visible: boolean) => void
}

/** The child: amber memory-echo that runs ahead along the hidden path. */
export function createChildSilhouette(): ChildSilhouette {
  const group = new THREE.Group()
  const mat = new THREE.MeshBasicMaterial({
    color: '#FFC074',
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const core = new THREE.Group()
  group.add(core)

  // winter coat body
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42, 4, 10), mat)
  body.position.y = 0.72
  core.add(body)
  // coat skirt flare
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.36, 10, 1, true), mat)
  skirt.position.y = 0.42
  core.add(skirt)
  // head + hood
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), mat)
  head.position.y = 1.14
  core.add(head)
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mat)
  hood.position.y = 1.17
  hood.rotation.x = -0.3
  core.add(hood)
  // scarf ribbon streaming back
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.025), mat)
  tail.position.set(0.09, 0.92, -0.2)
  tail.rotation.x = 0.75
  core.add(tail)
  const tail2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.02), mat)
  tail2.position.set(-0.08, 0.88, -0.22)
  tail2.rotation.x = 0.95
  core.add(tail2)

  const makeLimb = (len: number, rad: number): THREE.Group => {
    const pivot = new THREE.Group()
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(rad, len, 3, 8), mat)
    m.position.y = -len / 2
    pivot.add(m)
    return pivot
  }
  const legL = makeLimb(0.34, 0.07)
  legL.position.set(-0.1, 0.42, 0)
  core.add(legL)
  const legR = makeLimb(0.34, 0.07)
  legR.position.set(0.1, 0.42, 0)
  core.add(legR)
  const armL = makeLimb(0.3, 0.055)
  armL.position.set(-0.23, 0.9, 0)
  core.add(armL)
  const armR = makeLimb(0.3, 0.055)
  armR.position.set(0.23, 0.9, 0)
  core.add(armR)

  // glowing footprints trailing behind
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeGlowTexture(), color: '#FFB25E', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  glow.scale.setScalar(2.1)
  glow.position.y = 0.75
  group.add(glow)

  const trail = new THREE.Mesh(
    new THREE.CircleGeometry(0.9, 20),
    new THREE.MeshBasicMaterial({ color: '#FFB25E', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  trail.rotation.x = -Math.PI / 2
  trail.position.y = 0.02
  group.add(trail)

  group.visible = false

  const update = (t: number, visible: boolean): void => {
    group.visible = visible
    if (!visible) return
    const s = Math.sin(t * 13)
    const c = Math.cos(t * 13)
    legL.rotation.x = s * 0.95
    legR.rotation.x = -s * 0.95
    armL.rotation.x = -s * 0.85
    armR.rotation.x = s * 0.85
    // run lean + bounce
    core.rotation.x = 0.18 + Math.sin(t * 26) * 0.03
    core.rotation.z = Math.sin(t * 6.5) * 0.06
    core.position.y = Math.abs(s) * 0.12
    core.scale.setScalar(1 + c * 0.02)
    tail.rotation.z = Math.sin(t * 10) * 0.5
    tail2.rotation.z = Math.sin(t * 10 + 1.2) * 0.55
    glow.material.opacity = 0.42 + Math.sin(t * 5) * 0.12
    trail.scale.setScalar(1 + Math.sin(t * 3) * 0.08)
  }

  return { group, update }
}

export interface Shard {
  group: THREE.Group
  glow: THREE.Sprite
  mesh: THREE.Mesh
  update: (t: number) => void
}

export function createShard(): Shard {
  const group = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    color: '#FFB25E',
    emissive: new THREE.Color('#FFB25E'),
    emissiveIntensity: 2.4,
    roughness: 0.25,
    metalness: 0.2,
  })
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), mat)
  mesh.position.y = 0.9
  group.add(mesh)
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeGlowTexture(), color: '#FFB25E', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  glow.position.y = 0.9
  glow.scale.setScalar(1.6)
  group.add(glow)
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.02, 6, 32),
    new THREE.MeshBasicMaterial({ color: '#FFD9A8', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.9
  group.add(ring)
  const update = (t: number): void => {
    mesh.rotation.y = t * 1.6
    mesh.rotation.x = Math.sin(t * 0.9) * 0.35
    mesh.position.y = 0.9 + Math.sin(t * 2.1) * 0.12
    glow.position.y = mesh.position.y
    glow.material.opacity = 0.65 + Math.sin(t * 4) * 0.2
    ring.position.y = mesh.position.y
    ring.rotation.z = t * 0.8
    ring.scale.setScalar(1 + Math.sin(t * 3) * 0.08)
  }
  return { group, glow, mesh, update }
}
