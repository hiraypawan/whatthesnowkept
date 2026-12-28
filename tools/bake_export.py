"""Blender 4.x: blender -b scene.blend -P tools/bake_export.py -- --output public/models/baked

Fill PAIRS with the exact Outliner mesh names. Match the high and low transforms
in world space; the low needs a non-overlapping UV atlas on its active UV map.
Nimu's current OBJ inputs are nimu_fur, nimu_tail, nimu_scarf, nimu_scarftail,
nimu_bag and nimu_face. Join/retopologize those into one game mesh with material
slots as desired, and use the aligned sculpt as the high mesh. The existing
runtime still uses those OBJ parts until it is switched to the exported GLB.
Outputs are static meshes: rigging and animation exports are a separate step.
"""
import argparse
from pathlib import Path
import sys

import bpy

SIZE = 2048
LIMITS = dict(nimu=4000, cabin=15000, pine=6000, lantern_post=2000,
              mound=1000, shard=1000, cave_mouth=8000)
# (output slug, high mesh name, low mesh name, optional budget key)
PAIRS = [
    # ('nimu', 'Nimu_High', 'Nimu_Low', 'nimu'),
    # ('pine_01', 'Pine01_High', 'Pine01_Low', 'pine'),
]


def select(*objects, active):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = active


def tri_count(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def apply_decimation(obj, limit):
    before = tri_count(obj)
    if before < limit:
        return
    select(obj, active=obj)
    mod = obj.modifiers.new('Bake budget', 'DECIMATE')
    mod.ratio = (limit - 2) / before
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def material_copies(obj):
    if not obj.data.materials:
        obj.data.materials.append(bpy.data.materials.new(obj.name + '_baked'))
    result = []
    for i, material in enumerate(obj.data.materials):
        copy = material.copy() if material else bpy.data.materials.new(obj.name + '_baked')
        copy.use_nodes = True
        obj.data.materials[i] = copy
        result.append(copy)
    return result


def texture_nodes(materials, image):
    out = []
    for mat in materials:
        nodes = mat.node_tree.nodes
        for node in nodes:
            node.select = False
        tex = nodes.new('ShaderNodeTexImage')
        tex.label = image.name
        tex.image = image
        tex.select = True
        nodes.active = tex
        out.append(tex)
    return out


def bake_image(slug, channel, hi, low, materials, dst, extrusion, distance):
    image = bpy.data.images.new(f'{slug}_{channel.lower()}', SIZE, SIZE, alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    textures = texture_nodes(materials, image)
    select(hi, low, active=low)
    status = bpy.ops.object.bake(type=channel, target='IMAGE_TEXTURES',
                                 use_selected_to_active=True, use_clear=True,
                                 normal_space='TANGENT', margin=16,
                                 cage_extrusion=extrusion, max_ray_distance=distance)
    if 'FINISHED' not in status:
        raise RuntimeError(f'{slug}: {channel} bake did not finish')
    image.filepath_raw = str(dst / (image.name + '.png'))
    image.file_format = 'PNG'
    image.save()
    image.pack()
    return textures


def wire_maps(materials, normals, occlusion):
    group = bpy.data.node_groups.get('glTF Material Output')
    if group is None:
        group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        group.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    for mat, normal_tex, ao_tex in zip(materials, normals, occlusion):
        tree = mat.node_tree
        output = next((n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
        surface = output.inputs['Surface'] if output else None
        bsdf = surface.links[0].from_node if surface and surface.is_linked else None
        if bsdf is None or bsdf.type != 'BSDF_PRINCIPLED':
            raise ValueError(f'{mat.name}: connect a Principled BSDF directly to Material Output before baking')
        normal = tree.nodes.new('ShaderNodeNormalMap')
        tree.links.new(normal_tex.outputs['Color'], normal.inputs['Color'])
        tree.links.new(normal.outputs['Normal'], bsdf.inputs['Normal'])
        gltf = tree.nodes.new('ShaderNodeGroup')
        gltf.node_tree = group
        tree.links.new(ao_tex.outputs['Color'], gltf.inputs['Occlusion'])


def asset(slug, high_name, low_name, budget_key, args, dst):
    if not slug or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789_-' for c in slug):
        raise ValueError(f'Unsafe output slug: {slug!r}')
    hi = bpy.context.view_layer.objects.get(high_name)
    source = bpy.context.view_layer.objects.get(low_name)
    if hi is None or source is None or hi == source or hi.type != 'MESH' or source.type != 'MESH':
        raise ValueError(f'{slug}: two distinct visible meshes required ({high_name!r}, {low_name!r})')
    if not hi.visible_get() or not source.visible_get():
        raise ValueError(f'{slug}: unhide both source meshes in the active view layer')
    if not source.data.uv_layers.active:
        raise ValueError(f'{slug}: low mesh requires its own UV atlas')
    limit = LIMITS[budget_key] if budget_key else None
    low = source.copy()
    low.data = source.data.copy()
    low.name = slug
    bpy.context.collection.objects.link(low)
    try:
        select(low, active=low)
        # Freeze the game mesh before measuring it and baking its actual UVs.
        for mod in list(low.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        if args.decimate and limit:
            apply_decimation(low, limit)
        tris = tri_count(low)
        if limit is not None and tris >= limit:
            raise ValueError(f'{slug}: {tris:,} tris; expected strictly below {limit:,}. Retopologize or use --decimate.')
        for uv in low.data.uv_layers:
            uv.active_render = uv == low.data.uv_layers.active
        materials = material_copies(low)
        normals = bake_image(slug, 'NORMAL', hi, low, materials, dst, args.extrusion, args.ray_distance)
        occlusion = bake_image(slug, 'AO', hi, low, materials, dst, args.extrusion, args.ray_distance)
        wire_maps(materials, normals, occlusion)
        select(low, active=low)
        path = dst / (slug + '.glb')
        status = bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB',
                                            use_selection=True, export_animations=False,
                                            export_tangents=True)
        if 'FINISHED' not in status or not path.is_file():
            raise RuntimeError(f'{slug}: GLB export did not finish')
        return slug, tri_count(hi), tris, path.stat().st_size
    finally:
        mesh = low.data
        bpy.data.objects.remove(low, do_unlink=True)
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', default='public/models/baked')
    parser.add_argument('--decimate', action='store_true')
    parser.add_argument('--extrusion', type=float, default=0.03, help='Projection cage extrusion in scene units')
    parser.add_argument('--ray-distance', type=float, default=0.10, help='Maximum projection ray distance in scene units')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    if not PAIRS:
        parser.error('Fill PAIRS with your Blender Outliner mesh names first.')
    if len({row[0] for row in PAIRS}) != len(PAIRS):
        parser.error('Each asset needs a unique output slug.')
    if args.extrusion < 0 or args.ray_distance <= 0:
        parser.error('Extrusion must be non-negative and ray distance must be positive.')
    dst = Path(args.output).resolve()
    dst.mkdir(parents=True, exist_ok=True)
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    scene = bpy.context.scene
    previous_engine = scene.render.engine
    previous_selection = tuple(bpy.context.selected_objects)
    previous_active = bpy.context.view_layer.objects.active
    rows, failures = [], []
    try:
        scene.render.engine = 'CYCLES'
        for row in PAIRS:
            try:
                rows.append(asset(*row, args, dst))
            except (RuntimeError, ValueError, KeyError) as err:
                failures.append(f'{row[0]}: {err}')
    finally:
        scene.render.engine = previous_engine
        select(*previous_selection, active=previous_active)
    print('\nAsset                         High tris    Game tris    GLB bytes')
    for slug, hi, low, size in rows:
        print(f'{slug:28} {hi:11,} {low:12,} {size:12,}')
    total = sum(row[3] for row in rows)
    print(f'Total embedded GLBs: {total:,} bytes (budget: < 20,000,000)')
    if total >= 20_000_000:
        failures.append('GLB total exceeds the v3 asset budget.')
    if failures:
        raise RuntimeError('\n'.join(failures))


if __name__ == '__main__':
    main()
