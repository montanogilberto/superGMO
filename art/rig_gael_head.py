"""Gives Gael Soldier (player 1) his realistic head: takes it from a textured scan, fits it on the body made by rig_soldier.py and exports him.

blender -b --factory-startup --python-exit-code 1 --python art/rig_gael_head.py -- \
    art/soldier.blend "<scan of Gael>/model.glb" client/src/assets/soldier.glb art/gael.blend

Run it after rig_soldier.py, which writes the same soldier.glb with the old head. The scan (43 MB) is not in the repository.
The body keeps its vertex colours. The head is a third material, "Head", with a texture: the game shades whatever has a texture smoothly.
"""
import os
import sys

import bmesh
import bpy
import numpy as np

body_file, scan_file, glb, blend = sys.argv[sys.argv.index('--') + 1:]
SCALE = 0.9
TEXTURE = 1024
CROWN = 1.75  # height of the soldier
NECK = 0.42   # how far under the crown the scan is cut, in its own units
SHIRT = 0.315  # nothing above this can be T-shirt
LIGHT = 1.3  # the scan is darker than Gael and than the soldier's hands
CENTRE = (0.027, -0.0515)  # middle of the head from face to nape: on the soldier (x) and on the scan (y)

bpy.ops.wm.open_mainfile(filepath=os.path.abspath(body_file))
soldier, rig = bpy.data.objects['Soldier'], bpy.data.objects['Rig']

# ---- the old head and its neck go away: they are the only thing that follows the Head bone
group = soldier.vertex_groups['Head'].index
bm = bmesh.new()
bm.from_mesh(soldier.data)
deform = bm.verts.layers.deform.active
old = [v for v in bm.verts if v[deform].get(group, 0) > 0.5]
assert len(old) == 1202, f'expected the head of rig_soldier.py, found {len(old)} vertices'
bmesh.ops.delete(bm, geom=old, context='VERTS')
bm.to_mesh(soldier.data)
bm.free()

# ---- read the scan
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(scan_file))
added = [o for o in bpy.data.objects if o not in before]
scan = next(o for o in added if o.type == 'MESH')
bpy.context.view_layer.update()
scan.data.transform(scan.matrix_world)
scan.parent = None
scan.matrix_world.identity()
for o in added:
    if o is not scan:
        bpy.data.objects.remove(o)
image = next(n.image for n in scan.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and 'BaseColor' in n.image.name)
w, h = image.size
px = np.empty(w * h * 4, np.float32)
image.pixels.foreach_get(px)
px = px.reshape(h, w, 4)[..., :3]

# ---- keep head and neck, without the T-shirt: it is white, and skin never is
bm = bmesh.new()
bm.from_mesh(scan.data)
uv = bm.loops.layers.uv.active
crown = max(v.co.z for v in bm.verts)


def cloth(f):
    if f.calc_center_median().z > crown - SHIRT:
        return False
    u, v = (sum(l[uv].uv[k] for l in f.loops) / len(f.loops) for k in (0, 1))
    r, _, b = px[int(v * h) % h, int(u * w) % w]
    return b > r * 0.8


drop = [f for f in bm.faces if f.calc_center_median().z < crown - NECK or cloth(f)]
bmesh.ops.delete(bm, geom=drop, context='FACES')
# Scraps left around the shirt.
bm.verts.ensure_lookup_table()
left, biggest = set(bm.verts), set()
while left:
    island, queue = set(), [left.pop()]
    while queue:
        v = queue.pop()
        island.add(v)
        for e in v.link_edges:
            n = e.other_vert(v)
            if n in left:
                left.remove(n)
                queue.append(n)
    if max(v.co.z for v in island) < crown - SHIRT:
        bmesh.ops.delete(bm, geom=list(island), context='VERTS')
for v in bm.verts:
    x, y, z = v.co
    v.co = (CENTRE[0] - SCALE * (y - CENTRE[1]), SCALE * x, CROWN + SCALE * (z - crown))  # faces -Y in the scan, +X in the game
# The start of the shoulders would come out through the collar.
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < 1.46 and abs(f.calc_center_median().y) > 0.072], context='FACES')
bm.to_mesh(scan.data)
bm.free()
scan.data.shade_smooth()

# ---- its own small texture, copied from the scan's
bpy.ops.object.select_all(action='DESELECT')
scan.select_set(True)
bpy.context.view_layer.objects.active = scan
old_uv = scan.data.uv_layers.active.name
scan.data.uv_layers.new(name='Head')
scan.data.uv_layers['Head'].active = True
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.003)
bpy.ops.object.mode_set(mode='OBJECT')

atlas = bpy.data.images.new('Gael', TEXTURE, TEXTURE)
atlas.generated_color = (0.35, 0.2, 0.14, 1)
copy = bpy.data.materials.new('Copy')
copy.use_nodes = True
n = copy.node_tree
n.nodes.clear()
where, read, emit, out, target = (n.nodes.new(k) for k in ('ShaderNodeUVMap', 'ShaderNodeTexImage', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial', 'ShaderNodeTexImage'))
where.uv_map, read.image, target.image = old_uv, image, atlas
emit.inputs['Strength'].default_value = LIGHT
n.links.new(where.outputs[0], read.inputs[0])
n.links.new(read.outputs[0], emit.inputs[0])
n.links.new(emit.outputs[0], out.inputs[0])
n.nodes.active = target
scan.data.materials.clear()
scan.data.materials.append(copy)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 4
scene.cycles.use_denoising = False
bpy.ops.object.bake(type='EMIT', margin=8, use_clear=False)
atlas.pack()
scan.data.uv_layers.remove(scan.data.uv_layers[old_uv])

m = bpy.data.materials.new('Head')
m.use_nodes = True
b = m.node_tree.nodes['Principled BSDF']
b.inputs['Metallic'].default_value = 0
b.inputs['Roughness'].default_value = 0.8
t = m.node_tree.nodes.new('ShaderNodeTexImage')
t.image = atlas
m.node_tree.links.new(t.outputs[0], b.inputs['Base Color'])
scan.data.materials.clear()
scan.data.materials.append(m)
print(f'  head: {len(scan.data.polygons)} triangles', flush=True)

# ---- one mesh again
colour = scan.data.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
colour.data.foreach_set('color', np.ones(len(scan.data.loops) * 4, np.float32))
for a in [a.name for a in scan.data.color_attributes if a.name != 'Color']:
    scan.data.color_attributes.remove(scan.data.color_attributes[a])
scan.vertex_groups.new(name='Head').add(range(len(scan.data.vertices)), 1, 'REPLACE')
soldier.data.shade_smooth()  # fewer split vertices in the file; the game shades the body flat anyway
soldier.select_set(True)
bpy.context.view_layer.objects.active = soldier
bpy.ops.object.join()

bpy.data.orphans_purge(do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend), compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(glb), export_format='GLB', export_vertex_color='ACTIVE', export_animations=False,
                          export_image_format='JPEG', export_jpeg_quality=88, export_yup=True)
print(f'OK {len(soldier.data.polygons)} triangles')
