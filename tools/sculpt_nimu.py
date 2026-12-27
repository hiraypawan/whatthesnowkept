"""
What the Snow Kept - Nimu sculpt.
SDF (signed distance field) sculpt -> marching cubes -> OBJ meshes for the game.

Run:  python tools/sculpt_nimu.py
Out:  public/models/nimu_fur.obj, nimu_tail.obj, nimu_scarf.obj, nimu_scarftail.obj,
      nimu_bag.obj, nimu_face.obj, nimu_sculpt.obj (all merged, for preview)

Axes: Y up, +Z forward (Nimu faces +Z). Units match the game (Nimu ~1.2 tall).
"""
import os
import numpy as np
from skimage import measure

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'models')
os.makedirs(OUT, exist_ok=True)


# ---------------- SDF primitives ----------------
def ell(X, Y, Z, c, r):
    x, y, z = X - c[0], Y - c[1], Z - c[2]
    rx, ry, rz = r
    k0 = np.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2)
    k1 = np.sqrt((x / rx ** 2) ** 2 + (y / ry ** 2) ** 2 + (z / rz ** 2) ** 2) + 1e-9
    return k0 * (k0 - 1.0) / k1


def capsule(X, Y, Z, a, b, ra, rb):
    pax, pay, paz = X - a[0], Y - a[1], Z - a[2]
    bax, bay, baz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
    l2 = bax * bax + bay * bay + baz * baz + 1e-12
    h = np.clip((pax * bax + pay * bay + paz * baz) / l2, 0.0, 1.0)
    dx, dy, dz = pax - bax * h, pay - bay * h, paz - baz * h
    d = np.sqrt(dx * dx + dy * dy + dz * dz)
    return d - (ra + (rb - ra) * h)


def torus_y(X, Y, Z, c, R, t):
    x, y, z = X - c[0], Y - c[1], Z - c[2]
    q = np.sqrt(x * x + z * z) - R
    return np.sqrt(q * q + y * y) - t


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


# ---------------- noise ----------------
def _hash(i, j, k):
    n = np.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
    return n - np.floor(n)


def vnoise(X, Y, Z):
    xi, yi, zi = np.floor(X), np.floor(Y), np.floor(Z)
    xf, yf, zf = X - xi, Y - yi, Z - zi
    u = xf * xf * (3 - 2 * xf)
    v = yf * yf * (3 - 2 * yf)
    w = zf * zf * (3 - 2 * zf)
    c000 = _hash(xi, yi, zi)
    c100 = _hash(xi + 1, yi, zi)
    c010 = _hash(xi, yi + 1, zi)
    c110 = _hash(xi + 1, yi + 1, zi)
    c001 = _hash(xi, yi, zi + 1)
    c101 = _hash(xi + 1, yi, zi + 1)
    c011 = _hash(xi, yi + 1, zi + 1)
    c111 = _hash(xi + 1, yi + 1, zi + 1)
    x00 = c000 + (c100 - c000) * u
    x10 = c010 + (c110 - c010) * u
    x01 = c001 + (c101 - c001) * u
    x11 = c011 + (c111 - c011) * u
    y0 = x00 + (x10 - x00) * v
    y1 = x01 + (x11 - x01) * v
    return y0 + (y1 - y0) * w


def fbm(X, Y, Z, oct=3):
    s = 0.0
    a = 0.5
    f = 1.0
    for _ in range(oct):
        s = s + a * vnoise(X * f, Y * f, Z * f)
        f *= 2.03
        a *= 0.5
    return s


# ---------------- Nimu sculpt ----------------
def nimu_body(X, Y, Z):
    # torso -> chest -> neck -> head, all blended organically
    d = ell(X, Y, Z, (0, 0.335, -0.015), (0.265, 0.265, 0.245))          # hips
    d = smin(d, ell(X, Y, Z, (0, 0.505, 0.005), (0.272, 0.295, 0.255)), 0.09)   # torso
    d = smin(d, ell(X, Y, Z, (0, 0.515, 0.135), (0.225, 0.235, 0.185)), 0.08)   # chest
    d = smin(d, ell(X, Y, Z, (0, 0.685, 0.055), (0.185, 0.175, 0.185)), 0.07)   # neck
    d = smin(d, ell(X, Y, Z, (0, 0.865, 0.085), (0.295, 0.272, 0.275)), 0.07)   # cranium
    d = smin(d, ell(X, Y, Z, (0, 0.805, 0.325), (0.145, 0.112, 0.128)), 0.055)  # muzzle
    d = smin(d, ell(X, Y, Z, (0, 0.742, 0.265), (0.105, 0.070, 0.095)), 0.05)   # chin / jaw
    # cheek fluff (both sides)
    for s in (-1, 1):
        d = smin(d, ell(X, Y, Z, (s * 0.225, 0.795, 0.135), (0.115, 0.105, 0.105)), 0.055)
        # brow ridge
        d = smin(d, ell(X, Y, Z, (s * 0.115, 0.955, 0.255), (0.085, 0.045, 0.070)), 0.045)
        # ears: base ellipsoid + rounded tip capsule
        ear = ell(X, Y, Z, (s * 0.205, 1.07, 0.045), (0.088, 0.115, 0.058))
        ear = smin(ear, capsule(X, Y, Z, (s * 0.208, 1.115, 0.045), (s * 0.232, 1.185, 0.038), 0.048, 0.030), 0.04)
        d = smin(d, ear, 0.035)
        # inner ear hollow -> carved later with smax
        # thighs + shins + paws
        d = smin(d, ell(X, Y, Z, (s * 0.152, 0.245, 0.005), (0.132, 0.165, 0.148)), 0.06)
        d = smin(d, capsule(X, Y, Z, (s * 0.16, 0.195, 0.012), (s * 0.166, 0.062, 0.022), 0.085, 0.074), 0.05)
        d = smin(d, ell(X, Y, Z, (s * 0.172, 0.052, 0.072), (0.105, 0.060, 0.135)), 0.04)
        # toe bumps
        for tx, tz in ((-0.055, 0.165), (0.0, 0.185), (0.055, 0.165)):
            d = smin(d, ell(X, Y, Z, (s * 0.172 + tx, 0.042, tz), (0.038, 0.030, 0.042)), 0.02)
    # carve inner ear bowls
    for s in (-1, 1):
        bowl = ell(X, Y, Z, (s * 0.213, 1.085, 0.098), (0.052, 0.070, 0.042))
        d = smax(d, -bowl, 0.022)
    # eye sockets (shallow) so the eyes sit in the head
    for s in (-1, 1):
        d = smax(d, -ell(X, Y, Z, (s * 0.122, 0.888, 0.322), (0.062, 0.058, 0.045)), 0.03)
    return d


def nimu_tail(X, Y, Z):
    pts = [(0, 0.315, -0.20), (0.012, 0.300, -0.35), (0.035, 0.335, -0.49),
           (0.055, 0.430, -0.585), (0.062, 0.555, -0.60), (0.058, 0.665, -0.555)]
    rad = [0.078, 0.072, 0.066, 0.060, 0.056, 0.052]
    d = capsule(X, Y, Z, pts[0], pts[1], rad[0], rad[1])
    for i in range(1, len(pts) - 1):
        d = smin(d, capsule(X, Y, Z, pts[i], pts[i + 1], rad[i], rad[i + 1]), 0.03)
    # fluffy tip
    d = smin(d, ell(X, Y, Z, (0.056, 0.715, -0.535), (0.062, 0.080, 0.062)), 0.03)
    return d


def nimu_scarf(X, Y, Z):
    d = torus_y(X, Y, Z, (0, 0.688, 0.045), 0.208, 0.062)
    # knot
    d = smin(d, ell(X, Y, Z, (0.145, 0.672, -0.135), (0.072, 0.072, 0.062)), 0.03)
    return d


def nimu_scarftail(X, Y, Z):
    pts = [(0.155, 0.640, -0.165), (0.175, 0.545, -0.245), (0.185, 0.430, -0.315), (0.180, 0.330, -0.360)]
    rad = [(0.075, 0.058, 0.028), (0.082, 0.072, 0.026), (0.072, 0.068, 0.024), (0.056, 0.052, 0.022)]
    d = ell(X, Y, Z, pts[0], rad[0])
    for i in range(len(pts) - 1):
        # flattened ribbon: union of ellipsoids along the segment
        a, b = pts[i], pts[i + 1]
        for t in np.linspace(0.25, 0.75, 3):
            c = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
            d = smin(d, ell(X, Y, Z, c, rad[i] if t < 0.5 else rad[i + 1]), 0.02)
    return d


def nimu_bag(X, Y, Z):
    # rounded box on the back
    cx, cy, cz = 0.0, 0.470, -0.365
    hx, hy, hz = 0.155, 0.135, 0.088
    x, y, z = np.abs(X - cx) - hx, np.abs(Y - cy) - hy, np.abs(Z - cz) - hz
    qx = np.maximum(x, 0)
    qy = np.maximum(y, 0)
    qz = np.maximum(z, 0)
    box = np.sqrt(qx * qx + qy * qy + qz * qz) + np.minimum(np.maximum(x, np.maximum(y, z)), 0) - 0.032
    box = smax(box, np.abs(box) - 0.02, 0.0)
    # flap
    flap = ell(X, Y, Z, (0.0, 0.560, -0.352), (0.168, 0.052, 0.100))
    d = smin(box, flap, 0.02)
    # strap over the shoulders
    strap = torus_y(X, Y, Z, (0, 0.470, 0.02), 0.245, 0.022)
    strap = smax(strap, X - 0.075, 0.01)  # keep one shoulder strap side only
    d = smin(d, strap, 0.02)
    return d


def nimu_face(X, Y, Z):
    d = np.full(X.shape, 1e3, dtype=np.float32)
    for s in (-1, 1):
        d = np.minimum(d, ell(X, Y, Z, (s * 0.120, 0.888, 0.318), (0.052, 0.055, 0.048)))
    # nose pad
    d = np.minimum(d, ell(X, Y, Z, (0.0, 0.782, 0.418), (0.042, 0.033, 0.034)))
    # mouth line / philtrum
    d = np.minimum(d, capsule(X, Y, Z, (0, 0.780, 0.418), (0, 0.742, 0.412), 0.011, 0.008))
    return d


# ---------------- marching cubes ----------------
def mesh_from_sdf(fn, bounds, h, eps=0.0016):
    xs = np.arange(bounds[0][0], bounds[0][1], h, dtype=np.float32)
    ys = np.arange(bounds[1][0], bounds[1][1], h, dtype=np.float32)
    zs = np.arange(bounds[2][0], bounds[2][1], h, dtype=np.float32)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing='ij')
    V = fn(X, Y, Z).astype(np.float32)
    del X, Y, Z
    verts, faces, _n, _v = measure.marching_cubes(V, level=0.0, spacing=(h, h, h), gradient_direction='ascent')
    verts = verts + np.array([xs[0], ys[0], zs[0]], dtype=np.float32)
    # gradient normals (outward)
    gx = (fn(verts[:, 0] + eps, verts[:, 1], verts[:, 2]) - fn(verts[:, 0] - eps, verts[:, 1], verts[:, 2]))
    gy = (fn(verts[:, 0], verts[:, 1] + eps, verts[:, 2]) - fn(verts[:, 0], verts[:, 1] - eps, verts[:, 2]))
    gz = (fn(verts[:, 0], verts[:, 1], verts[:, 2] + eps) - fn(verts[:, 0], verts[:, 1], verts[:, 2] - eps))
    n = np.stack([gx, gy, gz], axis=1).astype(np.float32)
    n /= (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
    # make sure triangle winding matches outward normals
    a = faces[:, 0]
    b = faces[:, 1]
    c = faces[:, 2]
    fnrm = np.cross(verts[b] - verts[a], verts[c] - verts[a])
    if np.sum(np.einsum('ij,ij->i', fnrm, n[a])) < 0:
        faces = faces[:, ::-1]
    return verts.astype(np.float32), n, faces.astype(np.int32)


def displacing_fur(verts, normals, amount=0.0075, freq=26.0):
    """Push vertices along the normal with streaky noise so the silhouette reads as fur."""
    # streaks run downward -> stretch noise along Y
    n1 = fbm(verts[:, 0] * freq, verts[:, 1] * freq * 0.35, verts[:, 2] * freq, 2) - 0.5
    n2 = vnoise(verts[:, 0] * 70, verts[:, 1] * 26, verts[:, 2] * 70) - 0.5
    v = verts + normals * ((n1 * 1.5 + n2 * 0.5) * amount)[:, None]
    return v.astype(np.float32)


def fur_colors(verts, normals):
    """Snow-leopard coat: bright belly/muzzle, cool grey back, rosettes from noise."""
    x, y, z = verts[:, 0], verts[:, 1], verts[:, 2]
    white = np.array([0.93, 0.955, 0.98], dtype=np.float32)
    back = np.array([0.74, 0.80, 0.875], dtype=np.float32)
    spot = np.array([0.42, 0.48, 0.58], dtype=np.float32)
    paw = np.array([0.62, 0.69, 0.79], dtype=np.float32)
    inner = np.array([0.72, 0.62, 0.62], dtype=np.float32)

    # back-ness: up + rear facing normals are darker, belly/front bright
    up = np.clip(normals[:, 1] * 0.9 + normals[:, 2] * -0.35 + 0.25, 0, 1)
    col = white[None, :] * (1 - up)[:, None] + back[None, :] * up[:, None]

    # rosettes on the back / top of head / outer limbs
    n = fbm(x * 12.0 + 3.1, y * 12.0, z * 12.0, 3)
    ring = np.abs(n - 0.5)
    rosette = np.exp(-(ring * ring) / 0.00085) * np.clip(up * 1.6 - 0.15, 0, 1)
    rosette *= (y > 0.15).astype(np.float32)
    col = col * (1 - rosette[:, None] * 0.85) + spot[None, :] * rosette[:, None] * 0.85

    # darker paws + lower legs
    leg = np.clip((0.16 - y) / 0.12, 0, 1)
    col = col * (1 - leg[:, None] * 0.55) + paw[None, :] * leg[:, None] * 0.55

    # inner ear tint (facing forward inside the ear bowl)
    ear = np.clip(1 - np.abs(np.abs(x) - 0.213) / 0.05, 0, 1) * np.clip((y - 1.02) / 0.06, 0, 1)
    ear *= np.clip((z - 0.05) / 0.05, 0, 1)
    col = col * (1 - ear[:, None] * 0.7) + inner[None, :] * ear[:, None] * 0.7

    # muzzle stays pure white
    mz = np.clip(1 - np.hypot(y - 0.80, (z - 0.33) * 1.5) / 0.16, 0, 1)
    col = col * (1 - mz[:, None] * 0.9) + white[None, :] * mz[:, None] * 0.9
    return np.clip(col, 0, 1).astype(np.float32)


def flat_colors(n, rgb):
    return np.tile(np.array(rgb, dtype=np.float32), (n, 1))


# ---------------- OBJ writer ----------------
def write_obj(path, meshes, with_colors=True):
    """meshes: list of (name, verts, normals, uvs_or_None, colors, faces)"""
    lines = ['# What the Snow Kept - procedural sculpt\n']
    offset = 1
    for name, verts, normals, uvs, colors, faces in meshes:
        lines.append(f'g {name}\n')
        for i, v in enumerate(verts):
            if with_colors:
                c = colors[i]
                lines.append(f'v {v[0]:.5f} {v[1]:.5f} {v[2]:.5f} {c[0]:.4f} {c[1]:.4f} {c[2]:.4f}\n')
            else:
                lines.append(f'v {v[0]:.5f} {v[1]:.5f} {v[2]:.5f}\n')
        for n in normals:
            lines.append(f'vn {n[0]:.4f} {n[1]:.4f} {n[2]:.4f}\n')
        if uvs is not None:
            for uv in uvs:
                lines.append(f'vt {uv[0]:.4f} {uv[1]:.4f}\n')
        for f in faces:
            a, b, c = f[0] + offset, f[1] + offset, f[2] + offset
            if uvs is not None:
                lines.append(f'f {a}/{a}/{a} {b}/{b}/{b} {c}/{c}/{c}\n')
            else:
                lines.append(f'f {a}//{a} {b}//{b} {c}//{c}\n')
        offset += len(verts)
    with open(path, 'w') as fh:
        fh.write(''.join(lines))


def main():
    parts = {}

    print('sculpting fur ...')
    b = [(-0.44, 0.44), (-0.02, 1.26), (-0.32, 0.50)]
    v, n, f = mesh_from_sdf(nimu_body, b, 0.0150)
    v = displacing_fur(v, n, 0.0075, 26.0)
    c = fur_colors(v, n)
    parts['nimu_fur'] = (v, n, None, c, f)
    print(f'  fur: {len(v)} verts, {len(f)} tris')

    print('sculpting tail ...')
    b = [(-0.10, 0.20), (0.18, 0.84), (-0.72, -0.10)]
    v, n, f = mesh_from_sdf(nimu_tail, b, 0.0105)
    v = displacing_fur(v, n, 0.009, 34.0)
    c = fur_colors(v, n)
    parts['nimu_tail'] = (v, n, None, c, f)
    print(f'  tail: {len(v)} verts, {len(f)} tris')

    print('sculpting scarf ...')
    b = [(-0.32, 0.32), (0.58, 0.80), (-0.24, 0.32)]
    v, n, f = mesh_from_sdf(nimu_scarf, b, 0.0130)
    c = flat_colors(len(v), (0.96, 0.63, 0.27))
    parts['nimu_scarf'] = (v, n, None, c, f)
    print(f'  scarf: {len(v)} verts, {len(f)} tris')

    print('sculpting scarf tail ...')
    b = [(0.02, 0.30), (0.24, 0.72), (-0.44, -0.06)]
    v, n, f = mesh_from_sdf(nimu_scarftail, b, 0.0100)
    c = flat_colors(len(v), (0.93, 0.58, 0.23))
    parts['nimu_scarftail'] = (v, n, None, c, f)
    print(f'  scarftail: {len(v)} verts, {len(f)} tris')

    print('sculpting bag ...')
    b = [(-0.30, 0.30), (0.28, 0.72), (-0.55, 0.16)]
    v, n, f = mesh_from_sdf(nimu_bag, b, 0.0165)
    c = flat_colors(len(v), (0.48, 0.31, 0.18))
    parts['nimu_bag'] = (v, n, None, c, f)
    print(f'  bag: {len(v)} verts, {len(f)} tris')

    print('sculpting face ...')
    b = [(-0.22, 0.22), (0.70, 0.98), (0.24, 0.47)]
    v, n, f = mesh_from_sdf(nimu_face, b, 0.0080)
    c = flat_colors(len(v), (0.055, 0.065, 0.085))
    parts['nimu_face'] = (v, n, None, c, f)
    print(f'  face: {len(v)} verts, {len(f)} tris')

    for name, (v, n, uv, c, f) in parts.items():
        write_obj(os.path.join(OUT, name + '.obj'), [(name, v, n, uv, c, f)], with_colors=False)

    # merged preview (face moved slightly forward so it is visible on top of the fur)
    preview = []
    for name, (v, n, uv, c, f) in parts.items():
        vv = v.copy()
        if name == 'nimu_face':
            vv[:, 2] += 0.012
        preview.append((name, vv, n, uv, c, f))
    write_obj(os.path.join(OUT, 'nimu_sculpt.obj'), preview, with_colors=False)

    total = sum(len(p[4]) for p in parts.values())
    print(f'done. {total} triangles total -> {OUT}')


if __name__ == '__main__':
    main()
