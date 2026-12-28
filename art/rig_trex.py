"""Slims, paints, saddles and rigs the T-Rex players ride, and exports it for the game.

blender -b --factory-startup --python-exit-code 1 --python art/rig_trex.py -- <trex.3mf> client/src/assets/trex.glb art/trex.blend

The 3MF is 8 loose grey parts with 4.9 million triangles, facing -Y, 134 units long. The result is one skinned mesh facing +X,
with two materials: "Hide" (vertex colours) and "Saddle". The origin is on the ground, under the rider.
Reading the 3MF takes half a minute. Pass a fourth path ending in .npz to keep the slimmed skin there and reuse it while changing colours or bones.
"""
import os
import re
import sys
import zipfile

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

source, glb, blend, *rest = sys.argv[sys.argv.index('--') + 1:]
cache = rest[0] if rest else None
SCALE = 0.027
CENTRE = (-2, -14)


def place(p):
    """Source coordinates to scene coordinates: turn to face +X, scale, and put the rider's seat over the origin."""
    return (-(p[1] - CENTRE[1]) * SCALE, (p[0] - CENTRE[0]) * SCALE, p[2] * SCALE)


def ramp(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---- read
def slim(v, f, cell=0.3):
    """Merges the vertices that share a cell of a fine grid: 4.9 million triangles are too many to work with."""
    k = np.round(v / cell).astype(np.int64) + 1000
    _, inv = np.unique(k[:, 0] * 4000000 + k[:, 1] * 2000 + k[:, 2], return_inverse=True)
    n = np.bincount(inv)
    v = np.stack([np.bincount(inv, v[:, i]) / n for i in range(3)], 1)
    f = inv[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return v, f


def read(path):
    xml = zipfile.ZipFile(path).read('3D/3dmodel.model')
    parts = []
    for a in re.finditer(rb'<vertices>', xml):
        b = xml.index(b'</vertices>', a.end())
        c = xml.index(b'<triangles>', b)
        d = xml.index(b'</triangles>', c)
        numbers = []
        for text, tags in ((xml[a.end():b], (b'<vertex x="', b'" y="', b'" z="', b'" />')), (xml[c + 11:d], (b'<triangle v1="', b'" v2="', b'" v3="', b'" />'))):
            for tag in tags:
                text = text.replace(tag, b' ')
            numbers.append(np.array(text.split(), dtype=float).reshape(-1, 3))
        parts.append(slim(numbers[0], numbers[1].astype(np.int64)))
    return parts


# ---- bones: name -> (parent, head, tail), in source coordinates.
BONES = {
    'Hips': (None, (-2, 0, 44), (-2, -20, 48)),
    'Neck': ('Hips', (-2, -36, 47), (1, -50, 52)),
    'Head': ('Neck', (1, -50, 52), (12, -74, 52)),
    'Tail1': ('Hips', (-2, 14, 46), (-1, 32, 47)),
    'Tail2': ('Tail1', (-1, 32, 47), (0, 50, 51)),
    'Tail3': ('Tail2', (0, 50, 51), (2, 75, 47)),
    # The model is in mid-stride: its left leg is behind and its right leg in front.
    'LeftUpLeg': ('Hips', (13, -7, 44), (18, -11, 25)),
    'LeftLeg': ('LeftUpLeg', (18, -11, 25), (19, 8, 15)),
    'LeftFoot': ('LeftLeg', (19, 8, 15), (21, 2, 2)),
    'RightUpLeg': ('Hips', (-15, -7, 44), (-19, -24, 26)),
    'RightLeg': ('RightUpLeg', (-19, -24, 26), (-19, -10, 14)),
    'RightFoot': ('RightLeg', (-19, -10, 14), (-20, -18, 2)),
}


def body(p):
    y = p[:, 1]
    neck, head = ramp(-y, 32, 46), ramp(-y, 46, 58)
    t1, t2, t3 = ramp(y, 6, 24), ramp(y, 25, 42), ramp(y, 44, 60)
    return {'Hips': (1 - neck) * (1 - t1), 'Neck': neck * (1 - head), 'Head': neck * head, 'Tail1': t1 * (1 - t2), 'Tail2': t2 * (1 - t3), 'Tail3': t3 * t2}


def rigid(bone):
    return lambda p: {bone: np.ones(len(p))}


def leg(side):
    knee, ankle = BONES[f'{side}Leg'][1], BONES[f'{side}Foot'][1]

    def w(p):
        hips = ramp(p[:, 2], 43, 55)
        # Across the knee and the ankle, along the line that halves each joint.
        shin = ramp((p[:, 1] - knee[1]) * 0.45 - (p[:, 2] - knee[2]) * 0.9, -5, 5)
        foot = ramp(ankle[2] - p[:, 2], -3, 4)
        return {'Hips': hips, f'{side}UpLeg': (1 - hips) * (1 - shin), f'{side}Leg': (1 - hips) * shin * (1 - foot), f'{side}Foot': (1 - hips) * shin * foot}
    return w


# In file order: name, weights.
PARTS = [('body', body), ('leg L', leg('Left')), ('head', rigid('Head')), ('arm R', body), ('neck', body), ('groin', rigid('Hips')), ('leg R', leg('Right')), ('arm L', body)]
TRIANGLES = 30000

bpy.ops.wm.read_factory_settings(use_empty=True)


def make(name, v, f):
    m = bpy.data.meshes.new(name)
    m.from_pydata(v.tolist(), [], f.tolist())
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    return o


def arrays(m):
    v = np.empty(len(m.vertices) * 3)
    n = np.empty(len(m.vertices) * 3)
    m.vertices.foreach_get('co', v)
    m.vertices.foreach_get('normal', n)
    return v.reshape(-1, 3), n.reshape(-1, 3)


def smoother(m, count):
    """Averages a value per vertex with its neighbours."""
    e = np.empty(len(m.edges) * 2, dtype=np.int64)
    m.edges.foreach_get('vertices', e)
    a, b = e.reshape(-1, 2).T
    n = np.bincount(np.r_[a, b], minlength=count).clip(1)
    return lambda x: np.stack([np.bincount(np.r_[a, b], np.r_[x[b, i], x[a, i]], minlength=count) for i in range(x.shape[1])], 1) / n[:, None]


def triangles(m):
    m.calc_loop_triangles()
    t = np.empty(len(m.loop_triangles) * 3, dtype=np.int64)
    m.loop_triangles.foreach_get('vertices', t)
    return t.reshape(-1, 3)


def nearest(points, queries):
    tree = KDTree(len(points))
    for i, p in enumerate(points):
        tree.insert(p, i)
    tree.balance()
    return np.array([tree.find(q)[1] for q in queries])


def linear(c):
    v = np.array([(c >> s) & 255 for s in (16, 8, 0)]) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


BACK, FLANK, BELLY, STRIPE = linear(0x35592B), linear(0x6E9440), linear(0xD9C48C), linear(0x223A1F)
CLAW, TOOTH, MOUTH, EYE, PUPIL = linear(0x2A2622), linear(0xF3ECD2), linear(0xA8453F), linear(0xFFC02E), linear(0x0B0B0B)


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[:, None]


# The head looks to its left and leans. `along` its snout, `aside` to its left, `level` with the lips.
def in_head(p):
    x, y = p[:, 0] - 8, p[:, 1] + 62
    along, aside = 0.42 * x - 0.91 * y, 0.91 * x + 0.42 * y
    return along, aside, p[:, 2] + 0.13 * aside


UPPER_LIP = ((0, 2.8, 6, 10, 14), (50.5, 49.4, 48.6, 48.7, 49.2))
LOWER_LIP = ((0.4, 2, 4.8, 8, 11), (45.7, 43.9, 41.1, 38.8, 37.7))


def paint(part, p, n, deep):
    """`part`: index in PARTS of each vertex; `deep`: in a wrinkle (-) or on a ridge (+)."""
    x, y, z = p.T
    names = np.array([name for name, _ in PARTS])[part]
    head, leg_ = names == 'head', np.char.startswith(names, 'leg')
    limb = leg_ | np.char.startswith(names, 'arm')
    along, aside, level = in_head(p)
    noise = np.sin(x * 0.9 + 2 * np.sin(y * 0.31)) * np.sin(y * 0.7 + z * 0.5)
    up = n[:, 2]
    c = mix(FLANK, BACK, ramp(up + noise * 0.12, 0.0, 0.8))
    c = mix(c, BELLY, ramp(-up + noise * 0.08, 0.15, 0.75) * (1 - ramp(y, 45, 75) * 0.5) * ~limb * ~(head & (level > 47)))
    # Stripes over the back, thinner towards the belly.
    band = np.sin(y * 0.62 + np.sin(z * 0.25) * 1.2 + noise * 0.35)
    c = mix(c, STRIPE, ramp(band, 0.35, 0.75) * ramp(up, -0.25, 0.35) * 0.75 * ~head)
    c = mix(c, BACK, ramp(-z, -14, -3) * 0.5 * leg_)
    light = 1 + np.clip(deep * 5, -0.5, 0.35)
    c = np.clip(c * light[:, None], 0, 1)
    top, bottom = np.interp(along, *UPPER_LIP), np.interp(along, *LOWER_LIP) + 2.2 * ramp(-aside, 0, 5)
    mouth = head & (along > 0.2) & (level < top) & (level > bottom)
    rim = (np.abs(aside) > 2.6) | (along > 9)
    corner = (np.abs(aside) > 2.6) & (along < 3)  # the skin of the cheek
    c[mouth & ~corner] = MOUTH
    c[mouth & rim & ~corner & ((top - level < 2.6) | (level - bottom < 2.6))] = TOOTH
    c[leg_ & (z < 3.4) & (deep > 0.09)] = CLAW
    return c


def fuse(parts):
    """One closed, light skin. The parts only touch, so they would open at the seams as soon as a leg moved."""
    assert len(parts) == len(PARTS), f'expected {len(PARTS)} parts, found {len(parts)}: this script is made for one model'
    points = np.concatenate([v for v, _ in parts])
    offsets = np.cumsum([0] + [len(v) for v, _ in parts])
    whole = make('Whole', points, np.concatenate([f + o for (_, f), o in zip(parts, offsets)]))
    remesh = whole.modifiers.new('Skin', 'REMESH')
    remesh.mode = 'VOXEL'
    remesh.voxel_size = 0.32
    remesh.adaptivity = 0

    def evaluated():
        return bpy.data.meshes.new_from_object(whole.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    skin = evaluated()
    fine, normals = arrays(skin)
    around = smoother(skin, len(fine))
    far = fine
    for _ in range(5):
        far = around(far)
    deep = around(((fine - far) * normals).sum(1)[:, None])[:, 0]
    decimate = whole.modifiers.new('Slim', 'DECIMATE')
    decimate.ratio = TRIANGLES / (len(skin.polygons) * 2)
    decimate.use_collapse_triangulate = True
    slimmed = evaluated()
    p, n = arrays(slimmed)
    part = np.concatenate([np.full(len(v), i) for i, (v, _) in enumerate(parts)])[nearest(points, p)]
    bpy.data.objects.remove(whole)
    return {'p': p, 'n': n, 'tris': triangles(slimmed), 'part': part, 'deep': deep[nearest(fine, p)]}


if cache and os.path.exists(cache):
    skin = dict(np.load(cache))
else:
    skin = fuse(read(source))
    if cache:
        np.savez(cache, **skin)
p, tris, part = skin['p'], skin['tris'], skin['part']
colour = paint(part, p, skin['n'], skin['deep'])
weight = np.zeros((len(p), len(BONES)))
for i, (_, weigh) in enumerate(PARTS):
    mine = part == i
    for bone, w in weigh(p[mine]).items():
        weight[mine, list(BONES).index(bone)] = w
edges = make('Edges', p, tris)
edges.data.update(calc_edges=True)
around = smoother(edges.data, len(p))
bpy.data.objects.remove(edges)
for _ in range(3):  # softens the step between a leg and the body
    weight = (weight + around(weight)) / 2

verts, faces, colours, weights, saddle = [p], [tris], [colour], [weight], [np.zeros(len(tris), bool)]


def add(v, f, c, bone, leather=False):
    faces.append(np.asarray(f) + sum(map(len, verts)))
    verts.append(np.asarray(v))
    colours.append(np.broadcast_to(c, (len(v), 3)))
    weights.append(np.tile(np.eye(len(BONES))[list(BONES).index(bone)], (len(v), 1)))
    saddle.append(np.full(len(f), leather))


# ---- eyes: a ball in each socket, with the pupil towards `look`.
EYE_RADIUS = 1.5
EYES = (((13.3, -58.6, 57.0), (1.06, 0.1, 0.05)), ((6.2, -65.8, 58.5), (-0.76, -0.74, 0.05)))
for centre, look in EYES:
    look = np.array(Vector(look).normalized())
    side = np.array(Vector((0, 0, 1)).cross(Vector(look)).normalized())
    above = np.cross(look, side)
    rows, cols = 9, 14
    v, c, f = [], [], []
    for i in range(rows):
        a = np.pi * i / (rows - 1)
        for j in range(cols):
            b = 2 * np.pi * j / cols
            v.append(np.array(centre) + EYE_RADIUS * (np.cos(a) * look + np.sin(a) * (np.cos(b) * side + np.sin(b) * above)))
            c.append(PUPIL if i < 2 else EYE)
            if i:
                k, m = (i - 1) * cols, (j + 1) % cols
                f += [(k + j, k + cols + j, k + cols + m), (k + j, k + cols + m, k + m)]
    add(v, f, np.array(c), 'Head')

# ---- saddle: a sheet laid over the back, by looking outwards from inside the body.
tree = BVHTree.FromPolygons(p.tolist(), tris.tolist())


def sheet(y0, y1, a0, a1, rows, cols, lift):
    v, f = [], []
    for i in range(rows + 1):
        for j in range(cols + 1):
            s, t = i / rows, j / cols
            a = np.radians(a0 + (a1 - a0) * t)
            d = Vector((np.sin(a), 0, np.cos(a)))
            y = y0 + (y1 - y0) * s
            # From outside inwards: the first thing met is the skin.
            hit = tree.ray_cast(Vector((-2, y, 44)) + d * 40, -d, 60)[0]
            v.append(np.array(hit) + np.array(d) * (-0.4 if i in (0, rows) or j in (0, cols) else lift(s, t)))
            if i and j:
                k = i * (cols + 1) + j
                f += [(k, k - 1, k - cols - 2), (k, k - cols - 2, k - cols - 1)]
    add(v, f, (1, 1, 1), 'Hips', True)


def horn(s, t):
    """Raised at the front and the back, so the rider sits in it."""
    return 1 + (2.2 * ramp(abs(s - 0.5), 0.3, 0.45)) * (1 - ramp(abs(t - 0.5), 0.1, 0.3))


sheet(-25, -5, -62, 62, 14, 22, horn)
sheet(-25, -22.5, 60, 300, 3, 40, lambda s, t: 0.5)

# ---- build one mesh
p = np.concatenate(verts)
trex = make('Trex', np.array([place(q) for q in p]), np.concatenate(faces))
mesh = trex.data
flags = np.concatenate(saddle)
for name, rough in (('Hide', 0.8), ('Saddle', 0.6)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Base Color'].default_value = (1, 1, 1, 1) if name == 'Hide' else (*linear(0x7A4322), 1)
    if name == 'Hide':
        a = m.node_tree.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Color'
        m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color'])
    mesh.materials.append(m)
mesh.polygons.foreach_set('material_index', flags.astype(np.int32))
mesh.polygons.foreach_set('use_smooth', np.ones(len(flags), bool))
attr = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
attr.data.foreach_set('color', np.c_[np.concatenate(colours), np.ones(len(p))].ravel())
mesh.color_attributes.active_color = attr
mesh.validate(verbose=False)

# ---- skeleton
arm = bpy.data.armatures.new('Rig')
rig = bpy.data.objects.new('Rig', arm)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, (parent, a, b) in BONES.items():
    e = arm.edit_bones.new(name)
    e.head, e.tail = place(a), place(b)
    if parent:
        e.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
rig.show_in_front = True
groups = {n: trex.vertex_groups.new(name=n) for n in BONES}
for i, row in enumerate(np.concatenate(weights)):
    for name, w in zip(BONES, row):
        if w > 0.004:
            groups[name].add([i], float(w), 'REPLACE')
trex.parent = rig
trex.modifiers.new('Rig', 'ARMATURE').object = rig

seat = p[np.abs(p[:, 1] - CENTRE[1]) < 3, 2].max() * SCALE
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend), compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(glb), export_format='GLB', export_normals=True, export_texcoords=False,
                          export_vertex_color='ACTIVE', export_animations=False, export_yup=True)
print(f'OK {len(p)} vertices, {len(mesh.polygons)} of {len(flags)} triangles, {len(BONES)} bones, seat at {seat:.2f}')
