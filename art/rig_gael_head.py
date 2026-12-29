"""Gives Gael Soldier (player 1) his realistic head and his camouflage: takes the head from a textured scan, fits it on the body made by
rig_soldier.py, paints the uniform and exports him.

blender -b --factory-startup --python-exit-code 1 --python art/rig_gael_head.py -- \
    art/soldier.blend "<scan of Gael>/model.glb" client/src/assets/soldier.glb art/gael.blend

Run it after rig_soldier.py, which writes the same soldier.glb with the old head. The scan (43 MB) is not in the repository.
The body swaps its vertex colours for a texture: a camouflage computed here, with the shade of folds and pockets baked in. "Team" is the
vest: grey in the texture, tinted by the game with the player's colour. The head is a third material, "Head", with its own texture.
"""
import math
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
soldier = bpy.data.objects['Soldier']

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


def textured(name, picture):
    if name in bpy.data.materials:  # the one of rig_soldier.py: the game needs the exact name
        bpy.data.materials.remove(bpy.data.materials[name])
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Metallic'].default_value = 0
    b.inputs['Roughness'].default_value = 0.8
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = picture
    m.node_tree.links.new(t.outputs[0], b.inputs['Base Color'])
    return m


scan.data.materials.clear()
scan.data.materials.append(textured('Head', atlas))
print(f'  head: {len(scan.data.polygons)} triangles', flush=True)

# ---- the uniform: which cloth each triangle is, from the colours of rig_soldier.py
def linear(c):
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in ((c >> k & 255) / 255 for k in (16, 8, 0))]


CAMO, PLAIN = 1, 0
#        colour in rig_soldier.py: (new colour, camouflage on top)
REPAINT = {0x59683F: (0x8B7D5E, CAMO), 0x3E4630: (0x84765A, CAMO), 0x22282A: (0x3A3730, PLAIN), 0x2E241C: (0x8A6B47, PLAIN), 0xD9A27A: (0x8C7350, PLAIN)}
VEST_GREY = 0.62
mesh = soldier.data
corner = np.empty(len(mesh.loops) * 4, np.float32)
mesh.color_attributes['Color'].data.foreach_get('color', corner)
start = np.empty(len(mesh.polygons), np.int32)
mesh.polygons.foreach_get('loop_start', start)
team = np.empty(len(mesh.polygons), np.int32)
mesh.polygons.foreach_get('material_index', team)
was = corner.reshape(-1, 4)[start, :3]
keys = np.array([linear(k) for k in REPAINT])
kind = np.abs(was[:, None] - keys[None]).sum(2).argmin(1)
new = np.array([[*linear(c), k] for c, k in REPAINT.values()], np.float32)[kind]
new[team == 1] = (VEST_GREY, VEST_GREY, VEST_GREY, PLAIN)
for name in [a.name for a in mesh.color_attributes]:
    mesh.color_attributes.remove(mesh.color_attributes[name])
plan = mesh.color_attributes.new('Plan', 'FLOAT_COLOR', 'CORNER')  # alpha: camouflage or not
plan.data.foreach_set('color', np.repeat(new, 3, 0).ravel())
mesh.shade_smooth()
mesh.set_sharp_from_angle(angle=math.radians(38))  # the edges of pockets and straps stay crisp

mesh.uv_layers.new(name='Head')
bpy.ops.object.select_all(action='DESELECT')
soldier.select_set(True)
bpy.context.view_layer.objects.active = soldier
shape = np.empty(len(mesh.vertices) * 3, np.float32)
mesh.vertices.foreach_get('co', shape)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
# Unwrapped from a smoothed copy of the shape: far fewer pieces than following every crease.
bpy.ops.mesh.vertices_smooth(factor=0.6, repeat=8)
bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0)
bpy.ops.object.mode_set(mode='OBJECT')
mesh.vertices.foreach_set('co', shape)
mesh.update()
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

cloth_map = bpy.data.images.new('Uniform', TEXTURE, TEXTURE)
cloth_map.generated_color = (0.25, 0.21, 0.15, 1)
paint = bpy.data.materials.new('Paint')
paint.use_nodes = True
n = paint.node_tree
n.nodes.clear()


def node(kind, **values):
    made = n.nodes.new(kind)
    for k, v in values.items():
        setattr(made, k, v)
    return made


place, plan_node = node('ShaderNodeNewGeometry'), node('ShaderNodeVertexColor', layer_name='Plan')


def patches(seed, size, low, high):
    """Horizontal blotches: 0 to 1, with soft or hard edges depending on how close `low` and `high` are."""
    move, noise, edge = node('ShaderNodeMapping'), node('ShaderNodeTexNoise'), node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    move.inputs['Location'].default_value = (seed * 7.3, seed * 3.1, seed * 5.7)
    move.inputs['Scale'].default_value = (size, size, size * 2.1)
    noise.inputs['Scale'].default_value = 1
    noise.inputs['Detail'].default_value = 3
    noise.inputs['Distortion'].default_value = 0.6
    edge.inputs['From Min'].default_value, edge.inputs['From Max'].default_value = low, high
    n.links.new(place.outputs['Position'], move.inputs[0])
    n.links.new(move.outputs[0], noise.inputs['Vector'])
    n.links.new(noise.outputs[0], edge.inputs[0])
    return edge.outputs[0]


def mix(amount, under, over, multiply=False):
    m = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY' if multiply else 'MIX')
    n.links.new(amount, m.inputs[0]) if not isinstance(amount, float) else setattr(m.inputs[0], 'default_value', amount)
    for socket, c in ((m.inputs[6], under), (m.inputs[7], over)):
        if isinstance(c, int):
            socket.default_value = (*linear(c), 1)
        else:
            n.links.new(c, socket)
    return m.outputs[2]


camo = plan_node.outputs[0]
for layer in ((patches(1, 7, 0.42, 0.6), 0x706B4A), (patches(2, 10, 0.55, 0.6), 0x5E4A34), (patches(3, 11, 0.56, 0.6), 0x55573A),
              (patches(4, 15, 0.63, 0.66), 0x382C21), (patches(5, 16, 0.62, 0.65), 0xB9AA86)):
    camo = mix(layer[0], camo, layer[1])
colour = mix(plan_node.outputs[1], plan_node.outputs[0], camo)
shade, lift = node('ShaderNodeAmbientOcclusion', samples=16), node('ShaderNodeMapRange')
shade.inputs['Distance'].default_value = 0.07
lift.inputs['To Min'].default_value = 0.3
n.links.new(shade.outputs['AO'], lift.inputs[0])
grey = node('ShaderNodeCombineColor')
for k in range(3):
    n.links.new(lift.outputs[0], grey.inputs[k])
emit, out, target = node('ShaderNodeEmission'), node('ShaderNodeOutputMaterial'), node('ShaderNodeTexImage', image=cloth_map)
n.links.new(mix(1.0, colour, grey.outputs[0], True), emit.inputs[0])
n.links.new(emit.outputs[0], out.inputs[0])
n.nodes.active = target
mesh.materials.clear()
mesh.materials.append(paint)
scene.cycles.samples = 16
bpy.ops.object.bake(type='EMIT', margin=6, use_clear=False)
cloth_map.pack()
mesh.color_attributes.remove(mesh.color_attributes['Plan'])
mesh.materials.clear()
mesh.materials.append(textured('Uniform', cloth_map))
mesh.materials.append(textured('Team', cloth_map))
mesh.polygons.foreach_set('material_index', team)
print('  uniform painted', flush=True)

# ---- one mesh again
for a in [a.name for a in scan.data.color_attributes]:
    scan.data.color_attributes.remove(scan.data.color_attributes[a])
scan.vertex_groups.new(name='Head').add(range(len(scan.data.vertices)), 1, 'REPLACE')
scan.select_set(True)
soldier.select_set(True)
bpy.context.view_layer.objects.active = soldier
bpy.ops.object.join()

assert [m.name for m in mesh.materials] == ['Uniform', 'Team', 'Head']
bpy.data.orphans_purge(do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend), compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(glb), export_format='GLB', export_vertex_color='NONE', export_animations=False,
                          export_image_format='JPEG', export_jpeg_quality=88, export_yup=True)
print(f'OK {len(soldier.data.polygons)} triangles')
