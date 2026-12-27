import fs from 'node:fs'

function loadObj(p) {
  const verts = [], tris = []
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const t = line.trim()
    if (t.startsWith('v ')) { const q = t.split(/\s+/); verts.push([+q[1], +q[2], +q[3]]) }
    else if (t.startsWith('f ')) {
      const q = t.split(/\s+/).slice(1).map((s) => parseInt(s.split('/')[0], 10) - 1)
      for (let i = 1; i + 1 < q.length; i++) tris.push([q[0], q[i], q[i + 1]])
    }
  }
  return { verts, tris }
}

function hitZ(tris, verts, x, y, fromZ = 5) {
  let best = -Infinity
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
    if (z > best) best = z
  }
  return best === -Infinity ? null : best
}

const face = loadObj('public/models/nimu_face.obj')
const fur = loadObj('public/models/nimu_fur.obj')

console.log('== OUTERMOST front surface in the eye region  (F=face z, U=fur z, max=what the eye must clear)')
console.log('          x=0.09       0.10          0.11          0.12          0.13')
for (let y = 0.90; y >= 0.855; y -= 0.005) {
  let line = `y=${y.toFixed(3)} `
  for (const x of [0.09, 0.10, 0.11, 0.12, 0.13]) {
    const f = hitZ(face.tris, face.verts, x, y)
    const u = hitZ(fur.tris, fur.verts, x, y)
    const m = Math.max(f ?? -99, u ?? -99)
    line += `${(f === null ? '--' : f.toFixed(3))}/${(u === null ? '--' : u.toFixed(3))}=${m < -9 ? '--' : m.toFixed(3)}`.padStart(15)
  }
  console.log(line)
}

console.log('\n== forehead + muzzle extremes (for eye height sanity)')
for (let y = 0.94; y >= 0.75; y -= 0.01) {
  const f = hitZ(face.tris, face.verts, 0, y)
  const u = hitZ(fur.tris, fur.verts, 0, y)
  console.log(`  y=${y.toFixed(2)} center: face=${f === null ? '--' : f.toFixed(3)} fur=${u === null ? '--' : u.toFixed(3)}`)
}