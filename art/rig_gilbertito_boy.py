"""Makes Gilbertito Soldier (player 2) from the detailed Tripo sculpt: simplifies, bakes one texture, adds bones, renders the lobby portrait.

blender -b --factory-startup --python-exit-code 1 --python art/rig_gilbertito_boy.py -- "<Gil soldier boy 3d model_Clone1.glb>" \
    client/src/assets/gilbertito-boy.glb art/gilbertito-boy.blend client/src/assets/gilbertito-boy.png

The source has 5.1 million triangles in 12 textured parts and weighs 190 MB, too much for git: it is not in the repository.
Bones, materials and axes are those of rig_soldier.py, so both characters share the game's animation code. Unlike Gael, he has a
texture instead of vertex colours. "Team" is the vest: grey in the texture, tinted by the game with the player's colour.
"""
import json
import math
import os
import struct
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector

source, glb, blend, portrait = sys.argv[sys.argv.index('--') + 1:]
SCALE = 1.75 / 0.981
TEXTURE = 1024
TEAM = 0xFF4D4D  # only for the portrait; the game brings its own


def place(p):
    """Source coordinates (Z up, facing -Y) to scene coordinates: turn to face +X and scale."""
    return (-p[1] * SCALE, p[0] * SCALE, p[2] * SCALE)


def ramp(v, a, b):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---- bones: name -> (parent, head, tail), in source coordinates.
BONES = {
    'Hips': (None, (0, 0.01, 0.51), (0, 0.01, 0.57)),
    'Spine': ('Hips', (0, 0.01, 0.57), (0, 0.015, 0.8)),
    'Head': ('Spine', (0, 0.015, 0.81), (0, 0.01, 0.98)),
}
for side, s in (('Left', 1), ('Right', -1)):
    BONES[f'{side}Arm'] = ('Spine', (0.102 * s, 0.02, 0.745), (0.142 * s, 0.018, 0.635))
    BONES[f'{side}ForeArm'] = (f'{side}Arm', (0.142 * s, 0.018, 0.635), (0.146 * s, -0.018, 0.49))
    BONES[f'{side}Hand'] = (f'{side}ForeArm', (0.146 * s, -0.018, 0.49), (0.125 * s, -0.04, 0.39))
    BONES[f'{side}UpLeg'] = ('Hips', (0.05 * s, 0.01, 0.5), (0.048 * s, 0.005, 0.26))
    BONES[f'{side}Leg'] = (f'{side}UpLeg', (0.048 * s, 0.005, 0.26), (0.05 * s, 0.02, 0.08))
    BONES[f'{side}Foot'] = (f'{side}Leg', (0.05 * s, 0.02, 0.08), (0.055 * s, -0.09, 0.02))


# ---- weights: rigid gear follows one bone, cloth blends across the joints.
def rigid(bone):
    return lambda x, y, z: {bone: 1}


def uniform(x, y, z):
    """Shirt and trousers are one piece. Under the vest there is no torso, so above the belt everything is sleeve or shoulder."""
    side, off = ('Left' if x > 0 else 'Right'), abs(x)
    arm = 0 if z < 0.465 else ramp(off, 0.112, 0.119) if z < 0.6 else ramp(off, 0.075, 0.11)
    fore = 1 - ramp(z, 0.6, 0.67)
    spine = ramp(z, 0.53, 0.6)
    leg = 1 - ramp(z, 0.4, 0.51)
    shin = 1 - ramp(z, 0.225, 0.29)
    left = ramp(x, -0.015, 0.015) if z > 0.3 else float(x > 0)
    trunk = 1 - arm
    out = {f'{side}Arm': arm * (1 - fore), f'{side}ForeArm': arm * fore, 'Spine': trunk * spine, 'Hips': trunk * (1 - spine) * (1 - leg)}
    for s, k in (('Left', left), ('Right', 1 - left)):
        out[f'{s}UpLeg'] = trunk * (1 - spine) * leg * k * (1 - shin)
        out[f'{s}Leg'] = trunk * (1 - spine) * leg * k * shin
    return out


# In file order: name, weights, triangles to keep.
PARTS = [
    ('uniform', uniform, 11000), ('boot R', rigid('RightFoot'), 900), ('vest', rigid('Spine'), 6500), ('hand R', rigid('RightHand'), 800),
    ('hand L', rigid('LeftHand'), 800), ('boot L', rigid('LeftFoot'), 900), ('knee pad R', uniform, 500), ('collar', rigid('Spine'), 700),
    ('knee pad L', uniform, 600), ('head', rigid('Head'), 4500), ('cap', rigid('Head'), 1300), ('trouser leg L', uniform, 900),
]
VEST = 2
HEAD = 9


# ---- read
data = np.memmap(source, np.uint8, 'r')
length = struct.unpack('<I', bytes(data[12:16]))[0]
gltf, binary = json.loads(bytes(data[20:20 + length])), data[28 + length:]


def accessor(i):
    a = gltf['accessors'][i]
    view = gltf['bufferViews'][a['bufferView']]
    kind = {5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
    width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    assert view.get('byteStride', np.dtype(kind).itemsize * width) == np.dtype(kind).itemsize * width
    at = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.array(binary[at:at + a['count'] * width * np.dtype(kind).itemsize]).view(kind).reshape(-1, width)


def base_colour(material):
    """Pixels of the colour texture, linear."""
    view = gltf['bufferViews'][gltf['images'][gltf['textures'][gltf['materials'][material]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['bufferView']]
    with tempfile.TemporaryDirectory() as d:
        file = os.path.join(d, 'colour.jpg')
        with open(file, 'wb') as f:
            f.write(bytes(binary[view['byteOffset']:view['byteOffset'] + view['byteLength']]))
        image = bpy.data.images.load(file)
        w, h = image.size
        px = np.empty(w * h * 4, np.float32)
        image.pixels.foreach_get(px)
        bpy.data.images.remove(image)
    px = px.reshape(h, w, 4)[..., :3]
    return np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)


def triangle_mesh(name, points, triangles):
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(points))
    m.vertices.foreach_set('co', points.astype(np.float32).ravel())
    m.loops.add(triangles.size)
    m.loops.foreach_set('vertex_index', triangles.astype(np.int32).ravel())
    m.polygons.add(len(triangles))
    m.polygons.foreach_set('loop_start', np.arange(0, triangles.size, 3, dtype=np.int32))
    m.update()
    return m


def show(mesh, name):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    return o


def paint(mesh, rgb):
    a = mesh.color_attributes.get('Color') or mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.column_stack([rgb, np.ones(len(rgb))]).astype(np.float32).ravel())


bpy.ops.wm.read_factory_settings(use_empty=True)
glow = bpy.data.materials.new('Painted')
glow.use_nodes = True
n = glow.node_tree
n.nodes.clear()
colour, emit, out = n.nodes.new('ShaderNodeVertexColor'), n.nodes.new('ShaderNodeEmission'), n.nodes.new('ShaderNodeOutputMaterial')
colour.layer_name = 'Color'
n.links.new(colour.outputs[0], emit.inputs[0])
n.links.new(emit.outputs[0], out.inputs[0])

assert len(gltf['meshes']) == len(PARTS), 'this script is made for one model'
dense, light = [], []
for (name, _, keep), m in zip(PARTS, gltf['meshes']):
    q = m['primitives'][0]
    p, uv, f = accessor(q['attributes']['POSITION']), accessor(q['attributes']['TEXCOORD_0']), accessor(q['indices']).reshape(-1, 3)
    px = base_colour(q['material'])
    h, w = px.shape[:2]
    c = px[np.floor((1 - uv[:, 1]) * h).astype(int) % h, np.floor(uv[:, 0] * w).astype(int) % w]
    # Join the vertices split at texture seams. The brightest copy wins: the others can fall on the black between texture islands.
    order = np.argsort(c.sum(1), kind='stable')
    p, c, back = p[order], c[order], np.argsort(order)
    points, inverse = np.unique(p, axis=0, return_inverse=True)
    inverse = inverse.ravel()
    rgb = np.zeros((len(points), 3), np.float32)
    rgb[inverse] = c
    f = inverse[back[f]]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    if len(dense) == VEST:
        grey = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        rgb = np.repeat(np.clip(grey / grey.mean() * 0.5, 0, 1)[:, None], 3, 1)
    mesh = triangle_mesh(name, np.column_stack([points[:, 0], -points[:, 2], points[:, 1]]), f)
    paint(mesh, rgb)
    mesh.materials.append(glow)
    o = show(mesh, f'{name} (dense)')
    mod = o.modifiers.new('Simplify', 'DECIMATE')
    mod.ratio = keep / len(f)
    low = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.remove(mod)
    low.color_attributes.remove(low.color_attributes['Color'])
    low.materials.clear()
    low.shade_smooth()
    dense.append(o)
    light.append(show(low, name))
    print(f'  {name}: {len(f)} -> {len(low.polygons)} triangles', flush=True)

# ---- one texture for everything, with twice the detail on the face
shapes = []
for o in light:
    shapes.append(np.empty(len(o.data.vertices) * 3, np.float32))
    o.data.vertices.foreach_get('co', shapes[-1])
bpy.ops.object.select_all(action='DESELECT')
for o in light:
    o.select_set(True)
bpy.context.view_layer.objects.active = light[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
# Unwrapped from a smoothed copy of the shape: far fewer pieces than following every crease.
bpy.ops.mesh.vertices_smooth(factor=0.6, repeat=12)
bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0)
bpy.ops.object.mode_set(mode='OBJECT')
for o, co in zip(light, shapes):
    o.data.vertices.foreach_set('co', co)
    o.data.update()
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode='OBJECT')
layer = light[HEAD].data.uv_layers.active.data
uv = np.empty(len(layer) * 2, np.float32)
layer.foreach_get('uv', uv)
layer.foreach_set('uv', uv * 2)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

atlas = bpy.data.images.new('Gilbertito', TEXTURE, TEXTURE)
atlas.generated_color = (0.25, 0.21, 0.15, 1)
materials = []
for name in ('Uniform', 'Team'):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Metallic'].default_value = 0
    b.inputs['Roughness'].default_value = 0.8
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = atlas
    m.node_tree.nodes.active = t
    m.node_tree.links.new(t.outputs[0], b.inputs['Base Color'])
    materials.append(m)
for i, o in enumerate(light):
    for m in materials:
        o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index', np.full(len(o.data.polygons), int(i == VEST), np.int32))

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 4
scene.cycles.use_denoising = False
for o in dense + light:
    o.hide_render = True
for high, low in zip(dense, light):
    high.hide_render = low.hide_render = False
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=0.008, max_ray_distance=0.03, margin=6, use_clear=False)
    high.hide_render = low.hide_render = True
atlas.pack()
print('  baked', flush=True)

# ---- portrait, from the sculpt
team = [((TEAM >> s & 255) / 255) ** 2.2 for s in (16, 8, 0)]
vest = dense[VEST].data
rgba = np.empty(len(vest.vertices) * 4, np.float32)
vest.color_attributes['Color'].data.foreach_get('color', rgba)
paint(vest, rgba.reshape(-1, 4)[:, :3] * np.array(team, np.float32))
for o in dense:
    o.hide_render = False
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'VERTEX'
scene.view_settings.view_transform = 'Standard'
scene.view_settings.exposure = 0.35
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 160
lens = bpy.data.cameras.new('Portrait')
lens.type, lens.ortho_scale = 'ORTHO', 0.33
camera = show(lens, 'Portrait')
away = Vector((0.45, -1, 0.12)).normalized()
camera.location = Vector((0, 0, 0.855)) + away * 3
camera.rotation_euler = (-away).to_track_quat('-Z', 'Y').to_euler()
scene.camera = camera
scene.render.filepath = os.path.abspath(portrait)
bpy.ops.render.render(write_still=True)
bpy.data.objects.remove(camera)
for o in dense:
    m = o.data
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(m)

# ---- one mesh with a skeleton
arm = bpy.data.armatures.new('Rig')
rig = show(arm, 'Rig')
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, (parent, a, b) in BONES.items():
    e = arm.edit_bones.new(name)
    e.head, e.tail = place(a), place(b)
    if parent:
        e.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
rig.show_in_front = True

for o, (_, weigh, _) in zip(light, PARTS):
    groups = {name: o.vertex_groups.new(name=name) for name in BONES}
    for v in o.data.vertices:
        w = weigh(*v.co)
        assert abs(sum(w.values()) - 1) < 1e-6
        for name, k in w.items():
            if k > 0.001:
                groups[name].add([v.index], k, 'REPLACE')
        v.co = place(v.co)
bpy.ops.object.select_all(action='DESELECT')
for o in light:
    o.hide_render = False
    o.select_set(True)
bpy.context.view_layer.objects.active = light[0]
bpy.ops.object.join()
boy = light[0]
boy.name = boy.data.name = 'Gilbertito'
boy.data.validate(verbose=False)
boy.parent = rig
boy.modifiers.new('Rig', 'ARMATURE').object = rig

bpy.data.orphans_purge(do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend), compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(glb), export_format='GLB', export_vertex_color='NONE', export_animations=False,
                          export_image_format='JPEG', export_jpeg_quality=88, export_yup=True)
print(f'OK {len(boy.data.vertices)} vertices, {len(boy.data.polygons)} triangles, {len(BONES)} bones')
