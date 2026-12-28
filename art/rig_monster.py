"""Slims, paints and rigs the monster, and exports it for the game: the boss (the Colossus) and a light copy for the small ones that come in groups.

blender -b --factory-startup --python-exit-code 1 --python art/rig_monster.py -- <monster.3mf> client/src/assets/monster.glb client/src/assets/monster-small.glb art/monster.blend

The 3MF is 8 loose grey parts with 5 million triangles, facing -Y, 134 units tall. The result is one skinned mesh facing +X, 4.6 units tall,
with materials "Hide" and "Metal" (vertex colours) and "Glow" (eyes and cheek lamps, lit by the game). "Cannon" and "CannonGlow" are apart so the game can leave the cannon out.
Reading the 3MF is slow. Pass a fifth path ending in .npz to keep the slimmed skin there and reuse it while changing colours or bones.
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

source, glb, small, blend, *rest = sys.argv[sys.argv.index('--') + 1:]
cache = rest[0] if rest else None
SCALE = 4.6 / 134.3
CENTRE = (-1, -10)
TRIANGLES = 45000
SMALL_TRIANGLES = 8000


def place(p):
    """Source coordinates to scene coordinates: turn to face +X and scale."""
    return (-(p[1] - CENTRE[1]) * SCALE, (p[0] - CENTRE[0]) * SCALE, p[2] * SCALE)


def ramp(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---- read
def slim(v, f, cell=0.3):
    """Merges the vertices that share a cell of a fine grid: 5 million triangles are too many to work with."""
    k = np.round(v / cell).astype(np.int64) + 1000
    _, inv = np.unique(k[:, 0] * 4000000 + k[:, 1] * 2000 + k[:, 2], return_inverse=True)
    n = np.bincount(inv)
    v = np.stack([np.bincount(inv, v[:, i]) / n for i in range(3)], 1)
    f = inv[f]
    return v, f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]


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
    'Hips': (None, (-1, -5, 54), (-1, -7, 64)),
    'Spine': ('Hips', (-1, -7, 64), (-1, -18, 100)),
    'Head': ('Spine', (-1, -36, 106), (-1, -72, 97)),
    'Jaw': ('Head', (-1, -55, 90), (-1, -68, 80)),
    'Cannon': ('Spine', (19, -14, 112), (19, -36, 126)),
    'LeftArm': ('Spine', (27, -19, 95), (39, -12, 76)),
    'LeftForeArm': ('LeftArm', (39, -12, 76), (43, -27, 59)),
    'LeftHand': ('LeftForeArm', (43, -27, 59), (43, -32, 45)),
    'RightArm': ('Spine', (-29, -21, 95), (-41, -14, 74)),
    'RightForeArm': ('RightArm', (-41, -14, 74), (-42, -33, 54)),
    'RightHand': ('RightForeArm', (-42, -33, 54), (-39, -41, 26)),
    'LeftUpLeg': ('Hips', (16, -7, 54), (24, -19, 34)),
    'LeftLeg': ('LeftUpLeg', (24, -19, 34), (28, -3, 19)),
    'LeftFoot': ('LeftLeg', (28, -3, 19), (34, -16, 2)),
    'RightUpLeg': ('Hips', (-16, -8, 54), (-21, -21, 34)),
    'RightLeg': ('RightUpLeg', (-21, -21, 34), (-27, -5, 19)),
    'RightFoot': ('RightLeg', (-27, -5, 19), (-33, -18, 2)),
    'Tail1': ('Hips', (-1, 4, 51), (-3, 22, 42)),
    'Tail2': ('Tail1', (-3, 22, 42), (3, 44, 29)),
    'Tail3': ('Tail2', (3, 44, 29), (18, 62, 24)),
    'Tail4': ('Tail3', (18, 62, 24), (37, 68, 25)),
}


def past(p, bone, width):
    """0 before the joint where `bone` starts, 1 after it, across the plane that halves the bend."""
    parent, at, tip = BONES[bone]
    before = np.subtract(at, BONES[parent][1]).astype(float)
    after = np.subtract(tip, at).astype(float)
    d = before / np.linalg.norm(before) + after / np.linalg.norm(after)
    return ramp((p - at) @ (d / np.linalg.norm(d)), -width, width)


def trunk(p):
    up = ramp(p[:, 2], 54, 76)
    return {'Hips': 1 - up, 'Spine': up}


def head(p):
    x, y, z = p.T
    neck = ramp(-y, 26, 46)
    lips = np.interp(-y, (55, 60, 68), (90, 90.5, 86))
    jaw = ramp(lips - z, -0.6, 0.8) * ramp(-y, 53, 59)
    return {'Spine': 1 - neck, 'Head': neck * (1 - jaw), 'Jaw': neck * jaw}


def arm(side):
    def w(p):
        out = ramp(np.abs(p[:, 0] + 1), 17, 27)
        fore, hand = past(p, f'{side}ForeArm', 6), past(p, f'{side}Hand', 3)
        return {'Spine': 1 - out, f'{side}Arm': out * (1 - fore), f'{side}ForeArm': out * fore * (1 - hand), f'{side}Hand': out * fore * hand}
    return w


def leg(side):
    def w(p):
        hips = ramp(p[:, 2], 47, 62)
        shin, foot = past(p, f'{side}Leg', 5), ramp(BONES[f'{side}Foot'][1][2] - p[:, 2], -3, 5)
        return {'Hips': hips, f'{side}UpLeg': (1 - hips) * (1 - shin) * (1 - foot), f'{side}Leg': (1 - hips) * shin * (1 - foot), f'{side}Foot': (1 - hips) * foot}
    return w


def tail(p):
    """By how far along the curl the nearest point is. The blade at the end folds back towards the body, but belongs to the last bone."""
    line = np.array([BONES[f'Tail{i}'][1] for i in (1, 2, 3, 4)] + [BONES['Tail4'][2]], dtype=float)
    best, where = np.full(len(p), np.inf), np.zeros(len(p))
    for i, (a, b) in enumerate(zip(line, line[1:])):
        t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        d = np.linalg.norm(p - a - t[:, None] * (b - a), axis=1)
        near = d < best
        best[near], where[near] = d[near], i + t[near]
    where[(p[:, 0] > 26) & (p[:, 2] < 22)] = 4
    s1, s2, s3, s4 = ramp(where, 0, 0.6), ramp(where, 0.7, 1.3), ramp(where, 1.7, 2.3), ramp(where, 2.7, 3.3)
    return {'Hips': 1 - s1, 'Tail1': s1 * (1 - s2), 'Tail2': s2 * (1 - s3), 'Tail3': s3 * (1 - s4), 'Tail4': s4}


def cannon(p):
    """The hose stays fixed to the back at its lower end."""
    fixed = ramp(p[:, 1], -4, 12) * ramp(-p[:, 2], -118, -104)
    return {'Cannon': 1 - fixed, 'Spine': fixed}


# In file order.
PARTS = [('head', head), ('arm R', arm('Right')), ('tail', tail), ('trunk', trunk), ('arm L', arm('Left')), ('leg L', leg('Left')), ('leg R', leg('Right')), ('cannon', cannon)]

bpy.ops.wm.read_factory_settings(use_empty=True)


def make(name, v, f):
    m = bpy.data.meshes.new(name)
    m.from_pydata(v.tolist(), [], f.tolist())
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    return o


def arrays(m):
    out = []
    for name in ('co', 'normal'):
        a = np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get(name, a)
        out.append(a.reshape(-1, 3))
    return out


def smoother(m, count):
    """Averages a value per vertex with its neighbours."""
    e = np.empty(len(m.edges) * 2, dtype=np.int64)
    m.edges.foreach_get('vertices', e)
    a, b = e.reshape(-1, 2).T
    ab, ba = np.r_[a, b], np.r_[b, a]
    n = np.bincount(ab, minlength=count).clip(1)
    return lambda x: np.stack([np.bincount(ab, x[ba, i], minlength=count) for i in range(x.shape[1])], 1) / n[:, None]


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


def fuse(parts):
    """One closed, light skin. The parts only touch, so they would open at the seams as soon as a limb moved."""
    assert len(parts) == len(PARTS), f'expected {len(PARTS)} parts, found {len(parts)}: this script is made for one model'
    points = np.concatenate([v for v, _ in parts])
    offsets = np.cumsum([0] + [len(v) for v, _ in parts])
    whole = make('Whole', points, np.concatenate([f + o for (_, f), o in zip(parts, offsets)]))
    remesh = whole.modifiers.new('Skin', 'REMESH')
    remesh.mode = 'VOXEL'
    remesh.voxel_size = 0.35
    remesh.adaptivity = 0

    def evaluated():
        return bpy.data.meshes.new_from_object(whole.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    skin = evaluated()
    fine, normals = arrays(skin)
    around = smoother(skin, len(fine))

    def height(passes, start):
        far = start
        for _ in range(passes):
            far = around(far)
        return far, ((fine - far) * normals).sum(1)
    far, deep = height(5, fine)
    _, spike = height(35, far)
    # Skin is wrinkled all over; armour is flat between its edges.
    rough = np.abs(deep)[:, None]
    for _ in range(14):
        rough = around(rough)
    decimate = whole.modifiers.new('Slim', 'DECIMATE')
    decimate.ratio = TRIANGLES / (len(skin.polygons) * 2)
    decimate.use_collapse_triangulate = True
    slimmed = evaluated()
    p, n = arrays(slimmed)
    part = np.concatenate([np.full(len(v), i) for i, (v, _) in enumerate(parts)])[nearest(points, p)]
    at = nearest(fine, p)
    bpy.data.objects.remove(whole)
    return {'p': p, 'n': n, 'tris': triangles(slimmed), 'part': part, 'deep': around(deep[:, None])[at, 0], 'spike': spike[at], 'rough': rough[at, 0]}


if cache and os.path.exists(cache):
    skin = dict(np.load(cache))
else:
    skin = fuse(read(source))
    if cache:
        np.savez(cache, **skin)
p, tris, part = skin['p'], skin['tris'], skin['part']


# ---- colours
def linear(c):
    v = np.array([(c >> s) & 255 for s in (16, 8, 0)]) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[:, None]


HIDE, HIDE_DARK, BELLY = linear(0x5B6470), linear(0x2F3640), linear(0x9A8A78)
PLATE, STEEL, BONE, MOUTH = linear(0x822C1F), linear(0x77818A), linear(0xE0CFA6), linear(0xB03A38)


def paint():
    x, y, z = p.T
    n, deep, spike, rough = skin['n'], skin['deep'], skin['spike'], skin['rough']
    name = np.array([k for k, _ in PARTS])[part]
    noise = np.sin(x * 0.9 + 2 * np.sin(y * 0.31)) * np.sin(y * 0.7 + z * 0.5)
    c = mix(HIDE, HIDE_DARK, ramp(n[:, 2] + noise * 0.2, -0.2, 0.9))
    c = mix(c, BELLY, ramp(-n[:, 1] - n[:, 2] * 0.5 + noise * 0.1, 0.5, 1.1) * (name == 'trunk') * (z < 88) * 0.7)
    armour = 1 - ramp(rough, 0.035, 0.06)
    armour *= name != 'cannon'
    c = mix(c, PLATE, armour)
    # Harness on the shoulders, hoses and the cannon are bare steel.
    harness = (name == 'cannon') | ((name == 'trunk') & (np.abs(x + 1) > 13.5) & (z > 86))
    c[harness] = STEEL
    metal = harness | (armour > 0.5)
    horn = ramp(spike, 0.75, 1.5) * ~harness * (1 - ramp(rough, 0.13, 0.2))
    c = mix(c, BONE, horn)
    toes = np.char.startswith(name, 'leg') & (z < 5) & (y < -17)
    c = mix(c, BONE, toes * ramp(-y, 17, 21))
    lips = np.interp(-y, (55, 60, 68), (90, 90.5, 86))
    inside = (name == 'head') & (y < -56) & (np.abs(x + 1) < 5.2) & (z < 92.5) & (z > 80.5)
    c[inside] = MOUTH
    teeth = (name == 'head') & (y < -59) & (lips - z < 5.5) & (z - lips < np.interp(-y, (62, 68), (3, 3.6))) & (spike > 0.35) & ((np.abs(x + 1) > 3.4) | (y < -66)) & (z < 93)
    c[teeth] = BONE
    metal &= ~(inside | teeth | (horn > 0.5))
    return np.clip(c * (1 + np.clip(deep * 4, -0.6, 0.4))[:, None], 0, 1), metal


colour, metal = paint()
weight = np.zeros((len(p), len(BONES)))
for i, (_, weigh) in enumerate(PARTS):
    mine = part == i
    for bone, w in weigh(p[mine]).items():
        weight[mine, list(BONES).index(bone)] = w
edges = make('Edges', p, tris)
edges.data.update(calc_edges=True)
around = smoother(edges.data, len(p))
bpy.data.objects.remove(edges)
for _ in range(3):  # softens the step between a limb and the body
    weight = (weight + around(weight)) / 2

HIDE_FACE, METAL_FACE, GLOW_FACE, CANNON_FACE, CANNON_GLOW_FACE = range(5)
verts, faces, colours, weights, kinds = [p], [tris], [colour], [weight], [np.where((part[tris] == len(PARTS) - 1).all(1), CANNON_FACE, np.where(metal[tris].sum(1) >= 2, METAL_FACE, HIDE_FACE))]


# ---- lamps: glowing balls half sunk in the skin.
def ball(centre, radius, bone, kind=GLOW_FACE):
    rows, cols = 9, 14
    v, f = [], []
    for i in range(rows):
        a = np.pi * i / (rows - 1)
        for j in range(cols):
            b = 2 * np.pi * j / cols
            v.append(np.array(centre) + radius * np.array((np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a))))
            if i:
                k, m = (i - 1) * cols, (j + 1) % cols
                f += [(k + j, k + cols + j, k + cols + m), (k + j, k + cols + m, k + m)]
    faces.append(np.array(f) + sum(map(len, verts)))
    verts.append(np.array(v))
    colours.append(np.ones((len(v), 3)))
    weights.append(np.tile(np.eye(len(BONES))[list(BONES).index(bone)], (len(v), 1)))
    kinds.append(np.full(len(f), kind))


tree = BVHTree.FromPolygons(p.tolist(), tris.tolist())
# y, z, radius, how far under the skin the centre is, bone
for y, z, radius, sunk, bone in ((-64.3, 97.3, 1.7, 0.8, 'Head'), (-52.5, 96.5, 1.5, 0.5, 'Head'), (-54.8, 101, 1.1, 0.4, 'Head'), (-55, 89, 1.1, 0.4, 'Head')):
    for side in (-1, 1):
        hit = tree.ray_cast(Vector((-1 + side * 16, y, z)), Vector((-side, 0, 0)), 16)[0]
        assert hit, f'no skin at {y}, {z}'
        ball((hit.x - side * sunk, y, z), radius, bone)
ball((19.15, -32.5, 126.6), 2.4, 'Cannon', CANNON_GLOW_FACE)

# ---- build one mesh
p = np.concatenate(verts)
monster = make('Monster', np.array([place(q) for q in p]), np.concatenate(faces))
mesh = monster.data
flags = np.concatenate(kinds)
for name, rough, metallic in (('Hide', 0.8, 0), ('Metal', 0.45, 0.5), ('Glow', 0.4, 0), ('Cannon', 0.45, 0.5), ('CannonGlow', 0.4, 0)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    if name.endswith('Glow'):
        b.inputs['Base Color'].default_value = (*linear(0xFF5A1F), 1)
        b.inputs['Emission Color'].default_value = (*linear(0xFF4A10), 1)
        b.inputs['Emission Strength'].default_value = 1
    else:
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
rig = bpy.data.objects.new('Rig', bpy.data.armatures.new('Rig'))
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, (parent, a, b) in BONES.items():
    e = rig.data.edit_bones.new(name)
    e.head, e.tail = place(a), place(b)
    if parent:
        e.parent = rig.data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
rig.show_in_front = True
groups = {n: monster.vertex_groups.new(name=n) for n in BONES}
for i, row in enumerate(np.concatenate(weights)):
    for name, w in zip(BONES, row):
        if w > 0.004:
            groups[name].add([i], float(w), 'REPLACE')
monster.parent = rig
monster.modifiers.new('Rig', 'ARMATURE').object = rig

bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend), compress=True)


def export(path):
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(path), export_format='GLB', export_normals=True, export_texcoords=False,
                              export_vertex_color='ACTIVE', export_animations=False, export_yup=True, export_apply=True)


export(glb)
light = monster.modifiers.new('Light', 'DECIMATE')
light.ratio = SMALL_TRIANGLES / len(mesh.polygons)
monster.modifiers.move(1, 0)  # before the bones
export(small)
print(f'OK {len(p)} vertices, {len(mesh.polygons)} of {len(flags)} triangles, {len(BONES)} bones, metal {metal.mean():.0%}')
