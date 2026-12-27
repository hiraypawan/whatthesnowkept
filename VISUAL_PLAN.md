# Visual upgrade plan — "What the Snow Kept"

Goal: replace the primitive low-poly look with a look that reads as **realistic-stylised
snow at night** — sculpted anatomy, believable materials, cinematic lighting.
Constraint: keep the 106 fps desktop target, the 19/19 QA gate, and the plain-Vite build.

## Why it looked bad
1. Nimu = 15 raw primitives (spheres, cones, boxes). No anatomy, no surface detail.
2. Environment = flat `PlaneGeometry` + `sin/cos` height, instanced cones for pines,
   dodecahedrons for rocks. No texture, no normals, no snow accumulation read.
3. Lighting = one hemisphere + one directional, no shadows, no sky, no bloom. Night snow
   has almost no contrast, so the shapes read as flat blobs.
4. Zero assets — `public/` is empty.

## Character pipeline (no Blender on this machine → SDF sculpt in Python)
`tools/sculpt_nimu.py` (numpy + scikit-image marching cubes):
- Nimu is defined as a **signed distance field**: ellipsoids + tapered capsules joined with
  polynomial smooth-min, so body parts fuse organically (neck into chest, thigh into shin).
- Marching cubes at ~1 cm voxels → 40–70k triangles, smooth normals from the SDF gradient.
- Fur micro-displacement along the normal + **vertex-colour coat**: white belly/muzzle,
  cool grey back, snow-leopard rosettes from 3-D noise, dark paws and inner ear.
- Separate meshes so the rig can still animate: `nimu_fur`, `nimu_tail` (pivot at tail root),
  `nimu_scarf` + `nimu_scarftail` (amber, emissive), `nimu_bag` (leather), `nimu_face`
  (eyes + nose, wet dark material).
- Child silhouette and the Warden get a matching higher-detail pass (less critical: they are
  silhouettes / shadow, so shape + rim light matter more than topology).

## Environment pipeline
- Terrain: 200×260 grid with **real fBm value-noise** + ridged valley walls, vertex-coloured
  snow (wind-scoured blue in hollows, bright on crests), plus a tiling **snow normal map**
  generated in `textures.ts` so the surface catches the moon.
- Pines: 5-tier layered cones per tree, snow-loaded (white top tier, dark green lower),
  instanced; trunks with snow collar. Random scale/rotation, no two identical.
- Rocks: displaced icosahedrons with snow caps (vertex colour by upward normal).
- Cabin: plank walls, snow-laden roof, glowing window (emissive + point light), chimney smoke.
- Lanterns: metal post, glass cage, flickering warm light with a soft halo sprite.
- Sky: gradient dome (deep indigo horizon → near black zenith) + star field + moon disc,
  matching `THREE.FogExp2` colour so distance dissolves into the sky.
- Particles: two snow layers (near big flakes w/ motion, far fine dust), wind-driven.

## Lighting / post
- Moon directional light with a 2048 shadow map (cabin, trees, Nimu cast shadows), cool key.
- Hemisphere fill (sky blue / snow bounce), warm point lights at lanterns + cabin window.
- ACES tone mapping, exposure ~1.05, subtle bloom on emissives via additive sprites
  (no EffectComposer — keeps the bundle small and the fps high).
- Vignette + film grain (already CSS) tuned down so snow detail survives.

## Order of work
1. `VISUAL_PLAN.md` (this file)
2. Nimu sculpt → `public/models/*.obj` → preview in terminal
3. Wire into `actors.ts` (async load, primitive fallback)
4. Environment pass in `world.ts` + `textures.ts`
5. Verify: `npm run build`, `node test/qa.mjs` 19/19, before/after screenshots
