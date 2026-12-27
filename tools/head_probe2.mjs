import fs from 'node:fs'

function loadObj(path) {
  const txt = fs.readFileSync(path, 'utf8')
  const verts = []
  const tris = []
  for (const line of txt.split('\n')) {
    const t = line.trim()
    if (!t || t[0] === '#') continue
    if (t.startsWith('v ')) {
      const p = t.split(/\s+/)
      verts.push([+p[1], +p[2], +p[3]])
    } else if (t.startsWith('f ')) {
      const p = t.split(/\s+/).slice(1).map((s) => parseInt(s.split('/')[0], 10) - 1)
      for (let i = 1; i + 1 < p.length; i++) tris.push([p[0], p[i], p[i + 1]])
    }
  }
  return { verts, tris }
}

// ray from (x,y,+BIG) along -z, return furthest -z crossing and its triangle normal
function hitZ(tris, verts, x, y, fromZ = 5) {
  let best = -Infinity
  let nrm = null
  for (const [a, b, c] of tris) {
    const A = verts[a], B = verts[b], C = verts[c]
    const e1 = [B[0]-A[0], B[1]-A[1], B[2]-A[2]]
    const e2 = [C[0]-A[0], C[1]-A[1], C[2]-A[2]]
    const d = [0, 0, -1]
    const h = [d[1]*e2[2]-d[2]*e2[1], d[2]*e2[0]-d[0]*e2[2], d[0]*e2[1]-d[1]*e2[0]]
    const det = e1[0]*h[0]+e1[1]*h[1]+e1[2]*h[2]
    if (Math.abs(det) < 1e-12) continue
    const inv = 1/det
    const s = [x-A[0], y-A[1], fromZ-A[2]]
    const u = (s[0]*h[0]+s[1]*h[1]+s[2]*h[2])*inv
    if (u < 0 || u > 1) continue
    const q = [s[1]*e1[2]-s[2]*e1[1], s[2]*e1[0]-s[0]*e1[2], s[0]*e1[1]-s[1]*e1[0]]
    const v = (d[0]*q[0]+d[1]*q[1]+d[2]*q[2])*inv
    if (v < 0 || u + v > 1) continue
    const t = (e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])*inv
    const z = fromZ + d[2]*t
    if (z > best) {
      best = z
      // geometric normal, oriented +z (towards viewer)
      let nx = e1[1]*e2[2]-e1[2]*e2[1]
      let ny = e1[2]*e2[0]-e1[0]*e2[2]
      let nz = e1[0]*e2[1]-e1[1]*e2[0]
      const L = Math.hypot(nx, ny, nz) || 1
      nx /= L; ny /= L; nz /= L
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz }
      nrm = [nx, ny, nz]
    }
  }
  return { z: best === -Infinity ? null : best, n: nrm }
}

const face = loadObj('public/models/nimu_face.obj')
const fur = loadObj('public/models/nimu_fur.obj')

console.log('== lobe scan: face surface z over the eye region (fur in parentheses)')
const HEAD = '        '
console.log(HEAD + ['x=0.06','0.08','0.10','0.11','0.12','0.13','0.14','0.16'].map(s => s.padStart(16)).join(''))
for (let y = 0.93; y >= 0.835; y -= 0.01) {
  let line = `y=${y.toFixed(3)} `
  for (const x of [0.06, 0.08, 0.10, 0.11, 0.12, 0.13, 0.14, 0.16]) {
    const f = hitZ(face.tris, face.verts, x, y)
    const u = hitZ(fur.tris, fur.verts, x, y)
    const cell = (f.z === null ? '.' : f.z.toFixed(3)) + '(' + (u.z === null ? '.' : u.z.toFixed(3)) + ')'
    line += cell.padStart(16)
  }
  console.log(line)
}

console.log('\n== muzzle scan (x -0.06..0.06, y 0.74..0.82)')
for (let y = 0.82; y >= 0.74; y -= 0.01) {
  let line = `y=${y.toFixed(3)} `
  for (const x of [-0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06]) {
    const f = hitZ(face.tris, face.verts, x, y)
    line += (f.z === null ? '.' : f.z.toFixed(3)).padStart(9)
  }
  console.log(line)
}

console.log('\n== final eye placement candidates (face surface + normal)')
const cands = [[0.105, 0.878], [0.11, 0.878], [0.115, 0.878], [0.11, 0.885], [0.115, 0.885], [0.12, 0.88]]
for (const [x, y] of cands) {
  const f = hitZ(face.tris, face.verts, x, y)
  const u = hitZ(fur.tris, fur.verts, x, y)
  if (f.z === null) { console.log(`  x=${x} y=${y} -> MISS`); continue }
  const n = f.n
  console.log(
    `  x=+-${x} y=${y}  faceZ=${f.z.toFixed(4)} furZ=${u.z === null ? '.' : u.z.toFixed(4)}` +
    ` normal=(${n[0].toFixed(2)}, ${n[1].toFixed(2)}, ${n[2].toFixed(2)})`,
  )
}