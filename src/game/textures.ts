import * as THREE from 'three'

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return [c, c.getContext('2d')!]
}

export function makeGlowTexture(inner = 'rgba(255,210,150,1)', outer = 'rgba(255,178,94,0)'): THREE.CanvasTexture {
  const [c, ctx] = canvas(128)
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, inner)
  g.addColorStop(0.35, inner.replace(/1\)$/, '0.55)'))
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function makeFootprintTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128)
  ctx.clearRect(0, 0, 128, 128)
  ctx.fillStyle = '#ffffff'
  // sole
  ctx.beginPath()
  ctx.ellipse(64, 78, 22, 30, 0, 0, Math.PI * 2)
  ctx.fill()
  // heel
  ctx.beginPath()
  ctx.ellipse(64, 112, 16, 13, 0, 0, Math.PI * 2)
  ctx.fill()
  // toes
  const toes: Array<[number, number, number]> = [
    [46, 36, 8],
    [58, 26, 8],
    [72, 26, 8],
    [84, 36, 7],
    [93, 48, 6],
  ]
  for (const [x, y, r] of toes) {
    ctx.beginPath()
    ctx.ellipse(x, y, r, r + 2, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  // soften
  ctx.globalCompositeOperation = 'destination-in'
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62)
  g.addColorStop(0, 'rgba(0,0,0,1)')
  g.addColorStop(0.75, 'rgba(0,0,0,0.9)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function makeSparkTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64)
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(220,240,255,0.8)')
  g.addColorStop(1, 'rgba(220,240,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function makeSnowNoiseTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256)
  const img = ctx.createImageData(256, 256)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(200 + Math.random() * 55)
    img.data[i] = v
    img.data[i + 1] = v
    img.data[i + 2] = 255
    img.data[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  // sprinkle brighter glints
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.4 + Math.random() * 0.6})`
    const r = Math.random() * 1.6 + 0.4
    ctx.beginPath()
    ctx.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(6, 6)
  return t
}

/** Deterministic pseudo-random from a seed. */
export function seeded(seed: number): () => number {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
