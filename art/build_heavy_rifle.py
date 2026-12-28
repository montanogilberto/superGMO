"""Turns the printable heavy rifle (5 million grey triangles) into the game weapon: light, painted, as GLB, plus the menu pictures.

  blender -b --factory-startup -P art/build_heavy_rifle.py -- <weapon.3mf>

The 3MF (73 MB) is not in the repository. `reduced.npz`, written to the temporary folder the first time, can be passed instead to repaint quickly.
Source: millimetres, Z up, muzzle towards -Y, 150 mm long. Result: metres, Y up, muzzle towards +X, origin where the hands expect it (players.ts).
"""
import math, os, random, re, sys, tempfile, zipfile
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ASSETS = os.path.join(ROOT, 'client/src/assets')
SOURCE = sys.argv[sys.argv.index('--') + 1]
TRIANGLES = 9000
SCALE = 0.8 / 150
ORIGIN = (0.0, 14.0, 35.0)  # millimetres; ends up at (0, 0, 0)

STEEL, FRAME, DARK, RUBBER = (0.16, 0.18, 0.19), (0.17, 0.2, 0.13), (0.045, 0.05, 0.055), (0.025, 0.027, 0.03)


def mesh_of(name, v, t):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', np.asarray(v, 'f4').ravel())
    me.loops.add(t.size); me.loops.foreach_set('vertex_index', t.ravel())
    me.polygons.add(len(t)); me.polygons.foreach_set('loop_start', np.arange(0, t.size, 3))
    me.update(calc_edges=True)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def decimate(o, triangles):
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = triangles / len(o.data.polygons)
    r = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    r.calc_loop_triangles()
    v = np.empty(len(r.vertices) * 3, 'f4'); r.vertices.foreach_get('co', v)
    t = np.empty(len(r.loop_triangles) * 3, 'i4'); r.loop_triangles.foreach_get('vertices', t)
    return v.reshape(-1, 3), t.reshape(-1, 3)


def read(path):
    if path.endswith('.npz'):
        d = np.load(path); return d['v'], d['t']
    vertex = re.compile(rb'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"'); triangle = re.compile(rb'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"')
    v, t = [], []
    with zipfile.ZipFile(path) as z, z.open('3D/3dmodel.model') as f:
        for line in f:
            if m := vertex.search(line): v.append(tuple(map(float, m.groups())))
            elif m := triangle.search(line): t.append(tuple(map(int, m.groups())))
    v, t = decimate(mesh_of('source', np.array(v, 'f4'), np.array(t, 'i4')), 150_000)
    cache = os.path.join(tempfile.gettempdir(), 'reduced.npz'); np.savez_compressed(cache, v=v, t=t); print('reduced copy:', cache)
    return v, t


def paint(c):
    """Colour of a point, by the part of the weapon it is on."""
    x, y, z = c
    if z > 52.5 and -5 < y < 23: return DARK          # sight
    if y > 41: return RUBBER if y > 69 or z > 50 else FRAME  # stock
    if y > 25 and z < 40: return RUBBER                # grip
    if z < 30 and y < 9: return DARK                   # magazine, under-barrel rail
    if y < -53: return STEEL                           # muzzle
    return FRAME


bpy.ops.wm.read_factory_settings(use_empty=True)
v, t = read(SOURCE)
v, t = decimate(mesh_of('mid', v, t), TRIANGLES)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)

tree = BVHTree.FromPolygons(v.tolist(), t.tolist())
gun = mesh_of('HeavyRifle', v, t)
me = gun.data
rng = random.Random(1)
rays = []
while len(rays) < 40:
    d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
    if 0.1 < d.length < 1: rays.append(d.normalized())
open_air = []
for p in me.vertices:
    up = [d if d.dot(p.normal) > 0 else -d for d in rays]
    open_air.append(sum(tree.ray_cast(p.co + p.normal * 0.15, d, 14)[0] is None for d in up) / len(up))

for name in ('Body', 'Team'): me.materials.append(bpy.data.materials.new(name))
colors = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
for f in me.polygons:
    c = f.center
    # The coil shows between the two halves of the handguard.
    team = -53 < c.y < -21 and 37 < c.z < 46 and abs(c.x) < 6.2
    f.material_index = 1 if team else 0
    base = (1, 1, 1) if team else paint(c)
    for li in f.loop_indices:
        a = open_air[me.loops[li].vertex_index]
        k = 0.35 + 0.95 * a
        colors.data[li].color = (*(min(1, b * k) for b in base), 1)
me.color_attributes.active_color = colors
print('coil faces', sum(f.material_index for f in me.polygons), 'of', len(me.polygons))

for p in me.vertices:
    x, y, z = p.co.x - ORIGIN[0], p.co.y - ORIGIN[1], p.co.z - ORIGIN[2]
    p.co = Vector((-y, x, z)) * SCALE  # the exporter turns Blender's Z up into Y up
me.shade_smooth()
me.set_sharp_from_angle(angle=math.radians(38))
me.update()


def shader(name, color, attribute=False, glow=0):
    m = bpy.data.materials[name]; m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = 0.35; b.inputs['Roughness'].default_value = 0.5
    if attribute:
        n = m.node_tree.nodes.new('ShaderNodeVertexColor'); n.layer_name = 'Color'
        m.node_tree.links.new(n.outputs['Color'], b.inputs['Base Color'])
    if glow: b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = glow


shader('Body', (1, 1, 1), attribute=True)
shader('Team', (0.04, 0.25, 1), glow=0.6)
bpy.ops.object.select_all(action='DESELECT'); gun.select_set(True); bpy.context.view_layer.objects.active = gun
bpy.ops.export_scene.gltf(filepath=os.path.join(ASSETS, 'heavy-rifle.glb'), export_format='GLB', use_selection=True, export_vertex_color='ACTIVE', export_texcoords=False, export_animations=False)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art/heavy-rifle.blend'), compress=True)

# ---- menu pictures, both from the same side
plain = []
def box(size, at, name, color, glow=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at); o = bpy.context.object; o.scale = size; plain.append(o)
    if name not in bpy.data.materials: bpy.data.materials.new(name)
    shader(name, color, glow=glow); o.data.materials.append(bpy.data.materials[name])
box((0.7, 0.09, 0.11), (0, 0, 0), 'Plain', (0.05, 0.07, 0.06))      # the same three boxes as makeRifle (models.ts)
box((0.12, 0.07, 0.2), (-0.05, 0, -0.13), 'Plain', (0.05, 0.07, 0.06))
box((0.2, 0.1, 0.05), (0.12, 0, 0.07), 'Accent', (0.04, 0.25, 1), glow=0.35)

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 400, 160
scene.render.image_settings.file_format = 'WEBP'; scene.render.image_settings.color_mode = 'RGBA'; scene.render.image_settings.quality = 85
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new('w'); scene.world.use_nodes = True; scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.8, 0.9, 1, 1); scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.45
for energy, turn in ((2.6, (0.7, 0.2, 0.4)), (1.2, (1.2, 0, -0.6))):
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = energy; l.rotation_euler = turn; scene.collection.objects.link(l)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 0.9
look = Vector((0.25, -1, 0.3)).normalized()
cam.rotation_euler = (-look).to_track_quat('-Z', 'Y').to_euler()
for name, shown, middle in (('weapon-heavy', [gun], (0.075, 0, -0.02)), ('weapon-rifle', plain, (0, 0, -0.08))):
    for o in [gun, *plain]: o.hide_render = o not in shown
    cam.location = Vector(middle) + look * 3
    scene.render.filepath = os.path.join(ASSETS, name + '.webp'); bpy.ops.render.render(write_still=True)
