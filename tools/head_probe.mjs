import fs from 'node:fs'

function loadObj(path) {
  const txt = fs.readFileSync(path, 'utf8')
  const verts = []
  const tris = []
  for (const line of txt.split('\n')) {
    const t = line.trim()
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

function bbox(verts) {
  const mn = [Infinity, Infinity, Infinity]
  const mx = [-Infinity, -Infinity, -Infinity]
  for (const v of verts) for (let i = 0; i < 3; i++) { if (v[i] < mn[i]) mn[i] = v[i]; if (v[i] > mx[i]) mx[i] = v[i] }
  return { mn, mx }
}

// max-z surface over an (x,y) grid via ray/triangle intersect (ray along -z)
function surfZ(tris, verts, x, y) {
  let best = -Infinity
  for (const [a, b, c] of tris) {
    const A = verts[a], B = verts[b], C = verts[c]
    const p0 = [x, y, 0], d = [0, 0, -1]
    const e1 = [B[0]-A[0], B[1]-A[1], B[2]-A[2]]
    const e2 = [C[0]-A[0], C[1]-A[1], C[2]-A[2]]
    const h = [d[1]*e2[2]-d[2]*e2[1], d[2]*e2[0]-d[0]*e2[2], d[0]*e2[1]-d[1]*e2[0]]
    const det = e1[0]*h[0]+e1[1]*h[1]+e1[2]*h[2]
    if (Math.abs(det) < 1e-12) continue
    const inv = 1/det
    const s = [p0[0]-A[0], p0[1]-A[1], p0[2]-A[2]]
    const u = (s[0]*h[0]+s[1]*h[1]+s[2]*h[2])*inv
    if (u < 0 || u > 1) continue
    const q = [s[1]*e1[2]-s[2]*e1[1], s[2]*e1[0]-s[0]*e1[2], s[0]*e1[1]-s[1]*e1[0]]
    const v = (d[0]*q[0]+d[1]*q[1]+d[2]*q[2])*inv
    if (v < 0 || u + v > 1) continue
    const t = (e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])*inv
    const z = p0[2] + d[2]*t
    if (z > best) best = z
  }
  return best
}

for (const name of ['nimu_face', 'nimu_fur']) {
  const { verts, tris } = loadObj(`public/models/${name}.obj`)
  const bb = bbox(verts)
  console.log(`\n== ${name}  verts=${verts.length} tris=${tris.length}`)
  console.log('  x', bb.mn[0].toFixed(3), '..', bb.mx[0].toFixed(3))
  console.log('  y', bb.mn[1].toFixed(3), '..', bb.mx[1].toFixed(3))
  console.log('  z', bb.mn[2].toFixed(3), '..', bb.mx[2].toFixed(3))
}

const face = loadObj('public/models/nimu_face.obj')
const fb = bbox(face.verts)
console.log('\n== face front-surface z map (ray along -z), rows top->bottom')
const COLS = 25, ROWS = 15
const x0 = fb.mn[0], x1 = fb.mx[0], y0 = fb.mn[1], y1 = fb.mx[1]
let header = '      '
for (let c = 0; c < COLS; c++) header += ((x0 + (c + 0.5) * (x1 - x0) / COLS).toFixed(2)).padStart(6)
console.log(header)
for (let r = 0; r < ROWS; r++) {
  const y = y1 - (r + 0.5) * (y1 - y0) / ROWS
  let line = 'y=' + y.toFixed(2) + ' '
  for (let c = 0; c < COLS; c++) {
    const x = x0 + (c + 0.5) * (x1 - x0) / COLS
    const z = surfZ(face.tris, face.verts, x, y)
    line += (z === -Infinity ? '   .  ' : z.toFixed(2).padStart(6))
  }
  console.log(line)
}

// where would a candidate eye land?
console.log('\n== candidate eye probes')
for (const [ex, ey] of [[0.079, 0.874], [0.079, 0.845], [0.075, 0.86], [0.09, 0.85], [0.07, 0.83], [0.06, 0.86]]) {
  const z = surfZ(face.tris, face.verts, ex, ey)
  const zl = surfZ(face.tris, face.verts, -ex, ey)
  console.log(`  x=±${ex} y=${ey}  surfZ= ${z === -Infinity ? 'MISS' : z.toFixed(4)} / ${zl === -Infinity ? 'MISS' : zl.toFixed(4)}`)
}