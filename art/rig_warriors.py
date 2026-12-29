"""Makes the two warriors, Grom (an orc) and Zul (a horned shaman), from their Tripo models: colours, neutral stance, bones and portraits.

blender -b --factory-startup --python-exit-code 1 --python art/rig_warriors.py -- grom|zul <model.3mf> \
    client/src/assets/<name>.glb art/<name>.blend client/src/assets/<name>-portrait.webp

Each 3MF is one grey mesh of about 18,000 triangles, 150 units tall, facing -Y, posed: turned to one side, legs apart, and Grom with an
axe on his shoulder. Here the axe is cut out and hung on his back, because in the game his hands hold a rifle. Bones, materials and axes
are those of rig_soldier.py, so every character shares the game's animation code. "Team" (Grom's crest and loincloth, Zul's skirt) is
painted in greys and tinted by the game with the player's colour.
"""
import math
import os
import re
import sys
import zipfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

who, source, glb, blend, portrait = sys.argv[sys.argv.index('--') + 1:]
SCALE = 0.0127
TEAM_PREVIEW = {'grom': 0xFF4D4D, 'zul': 0x3B8CFF}[who]  # only for the portrait; the game brings its own

SKIN = {'grom': 0x6F9440, 'zul': 0x8A6248}[who]
BONE, STEEL, IRON, LEATHER, BROWN, DARK = 0xD8CBA6, 0x9AA3A8, 0x565E66, 0x5A3B24, 0x7A5434, 0x2A2420
WOOD, BRASS, WRAP, CLOTH, GLOW, WHITE = 0x6B4A2C, 0xC2943C, 0xB7A684, 0x4A3A30, 0xFF7A1E, 0xFFFFFF
TEAM = 1 << 24  # added to a shade of grey

# ---- joints in source coordinates: the pose of the sculpt
if who == 'grom':
    TURN = -12  # degrees that bring the hips to face forwards
    TWIST, NOD = -6, 0  # the same for the chest and the head, on top of it
    J = {'hips': (3.3, 0, 57), 'waist': (2.5, 0, 71), 'neck': (4.5, 0, 104), 'crown': (6, -6, 128),
         'RArm': (-19, -4, 97), 'RFore': (-28, -4, 74), 'RHand': (-30.5, -11, 50), 'RTip': (-29, -13, 37),
         'LArm': (21, 7, 97), 'LFore': (31, 14, 80), 'LHand': (38, -8, 88), 'LTip': (40, -16, 97),
         'RUp': (-5, -2, 55), 'RLeg': (-9.5, -8, 33), 'RFoot': (-13.5, -5, 11), 'RToe': (-16.5, -22, 3),
         'LUp': (12, 0, 55), 'LLeg': (15.5, 8, 33), 'LFoot': (15.5, 14, 11), 'LToe': (26, 2, 3)}
    STANCE = 0.105 / SCALE
else:
    TURN = 20
    TWIST, NOD = 0, -20
    J = {'hips': (-0.5, 1, 74), 'waist': (0, 2, 88), 'neck': (0, 5, 119), 'crown': (-1, 2, 138),
         'RArm': (-14, 12.5, 112), 'RFore': (-22.5, 15.5, 89), 'RHand': (-30, 9.5, 75), 'RTip': (-30, 6, 67),
         'LArm': (16.5, 1, 112), 'LFore': (24.5, -5.5, 92), 'LHand': (26.8, -14, 78), 'LTip': (26.5, -17, 69),
         'RUp': (-8, 4, 72), 'RLeg': (-14.3, 11, 34), 'RFoot': (-16.8, 16, 10), 'RToe': (-29, 7, 3),
         'LUp': (7, -3, 72), 'LLeg': (17.6, -2.5, 34), 'LFoot': (23.6, -1, 10), 'LToe': (28, -16, 3)}
    STANCE = 0.11 / SCALE
J = {k: np.array(p, float) for k, p in J.items()}
BONES = {'Hips': (None, 'hips', 'waist'), 'Spine': ('Hips', 'waist', 'neck'), 'Head': ('Spine', 'neck', 'crown')}
for side, s in (('Left', 'L'), ('Right', 'R')):
    BONES[f'{side}Arm'] = ('Spine', f'{s}Arm', f'{s}Fore')
    BONES[f'{side}ForeArm'] = (f'{side}Arm', f'{s}Fore', f'{s}Hand')
    BONES[f'{side}Hand'] = (f'{side}ForeArm', f'{s}Hand', f'{s}Tip')
    BONES[f'{side}UpLeg'] = ('Hips', f'{s}Up', f'{s}Leg')
    BONES[f'{side}Leg'] = (f'{side}UpLeg', f'{s}Leg', f'{s}Foot')
    BONES[f'{side}Foot'] = (f'{side}Leg', f'{s}Foot', f'{s}Toe')
NAMES = list(BONES)


def show(mesh, name):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    return o


def ramp(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---- read
xml = zipfile.ZipFile(source).read('3D/3DModel.model').decode()
V = np.array([tuple(map(float, p)) for p in re.findall(r'<vertex\s+x="([^"]+)"\s+y="([^"]+)"\s+z="([^"]+)"', xml)])
F = np.array([tuple(map(int, t)) for t in re.findall(r'<triangle\s+v1="(\d+)"\s+v2="(\d+)"\s+v3="(\d+)"', xml)])
assert len(F) == {'grom': 18611, 'zul': 17037}[who], 'this script is made for two models'


def pieces(count, faces, links=None):
    """Groups of connected triangles, the biggest first: a number per triangle. `links`: which pairs of triangles count as joined."""
    parent = np.arange(count if links is None else len(faces))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for a, b in (links if links is not None else np.concatenate([faces[:, k:k + 2] for k in range(faces.shape[1] - 1)])):
        parent[find(a)] = find(b)
    roots = np.array([find(i) for i in (faces[:, 0] if links is None else range(len(faces)))])
    ids, inverse, size = np.unique(roots, return_inverse=True, return_counts=True)
    rank = np.empty(len(ids), int)
    rank[np.argsort(-size, kind='stable')] = np.arange(len(ids))
    return rank[inverse]


part = pieces(len(V), F)

# ---- Grom's axe: everything along the axis of its shaft, plus the blades
AXE_A, AXE_B = np.array([-17.44, 11.35, 121.07]), np.array([49.37, -15.96, 92.24])
AXIS = (AXE_B - AXE_A) / np.linalg.norm(AXE_B - AXE_A)
axe = np.zeros(len(F), bool)
if who == 'grom':
    q = V - AXE_A
    along = q @ AXIS
    away = np.linalg.norm(q - np.outer(along, AXIS), axis=1)
    axe = (away[F].max(1) < 5) | ((along[F].min(1) > 71) & (away[F].max(1) < 12)) | ((V[F][:, :, 0].max(1) < -9) & (V[F][:, :, 2].min(1) > 103) & (V[F][:, :, 1].min(1) > 9.5) & (along[F].min(1) < 8))

mesh = bpy.data.meshes.new('body')
mesh.from_pydata(V.tolist(), [], F[~axe].tolist())
b = bmesh.new()
b.from_mesh(mesh)
tag = b.faces.layers.int.new('part')
b.faces.ensure_lookup_table()
for f, p in zip(b.faces, part[~axe]):
    f[tag] = int(p) + 1
if axe.any():
    # Close what the axe leaves open: the back of the neck and the inside of the fist.
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS')
    rim = [e for e in b.edges if e.is_boundary and e.link_faces[0][tag] == 1]
    made = bmesh.ops.holes_fill(b, edges=rim, sides=0)['faces']
    made = bmesh.ops.triangulate(b, faces=made)['faces']
    for f in made:
        f[tag] = 1
    # Crumbs of the shaft left loose
    todo, crumbs = set(b.faces), []
    while todo:
        stack, group = [todo.pop()], []
        while stack:
            f = stack.pop()
            group.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g in todo:
                        todo.discard(g)
                        stack.append(g)
        if all(f[tag] == 1 for f in group) and len(group) < 200:
            crumbs += group
    bmesh.ops.delete(b, geom=crumbs, context='FACES')
    print(f'  axe: {int(axe.sum())} triangles cut, {len(made)} to close the holes, {len(crumbs)} crumbs')
bmesh.ops.recalc_face_normals(b, faces=b.faces)
b.verts.ensure_lookup_table()
b.verts.index_update()
b.faces.ensure_lookup_table()
b.faces.index_update()
P = np.array([v.co[:] for v in b.verts])
T = np.array([[v.index for v in f.verts] for f in b.faces])
comp = np.array([f[tag] - 1 for f in b.faces])
N = np.array([f.normal[:] for f in b.faces])
C = P[T].mean(1)
# Pieces of armour are bounded by creases: triangles joined by anything flatter belong together and get one colour.
links = [[e.link_faces[0].index, e.link_faces[1].index] for e in b.edges
         if len(e.link_faces) == 2 and e.calc_face_angle_signed(0) > math.radians(-28)]
patch = pieces(0, T, np.array(links))
b.free()

# ---- colours
x, y, z = C.T
colour = np.full(len(T), SKIN)


def put(where, c):
    colour[where] = c


def near(p, r):
    return np.linalg.norm((C - np.array(p)) / np.array(r), axis=1) < 1


def settle():
    """The colour most of a patch has goes to all of it."""
    area = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1)
    for k in range(patch.max() + 1):
        i = np.flatnonzero(patch == k)
        if len(i) > 400:
            continue  # too big to be one thing
        seen, back = np.unique(colour[i], return_inverse=True)
        if len(seen) > 1:
            colour[i] = seen[np.argmax(np.bincount(back, weights=area[i]))]


def spikes(where, c):
    """Small pointed patches."""
    for k in np.unique(patch[where]):
        i = np.flatnonzero(patch == k)
        if 5 <= len(i) <= 22:
            q = P[np.unique(T[i])]
            size = np.linalg.svd(q - q.mean(0), compute_uv=False)
            if size[0] > 1.25 * size[1] and size[2] > 0.5 * size[1] and np.ptp(q, axis=0).max() > 4:
                colour[i] = c


if who == 'grom':
    main, legs = comp == 0, comp == 1
    crest = main & ((z > 129) | ((z > 116) & (y > 3) & (abs(x - 6) < 9)))
    put(crest, TEAM + 0xF0F0F0)
    put(main & (z < 71.5) & (x > -21), LEATHER)  # belt
    put(main & (z < 57) & (x > -21), IRON)  # hip plates
    right = main & (x < -20) & (z < 78.5)
    put(right & (z > 47), LEATHER)
    fore = J['LHand'] - J['LFore']
    t = (C - J['LFore']) @ fore / (fore @ fore)
    off = np.linalg.norm(C - J['LFore'] - np.outer(t, fore), axis=1)
    put(main & (x > 27) & (t > 0.3) & (t < 1.02) & (z < 95), LEATHER)
    put(main & (z < 116.5) & ~((x > 32) & (y < 4)) & ((x > 14) & (y > 1) & (z > 98) | (x > 9) & (y > 8) & (z > 91)), IRON)  # shoulder plate
    front = main & (y < -4) & (x > -16) & (x < 20)
    put(front & (abs(z - (80.6 + 0.27 * (x - 1))) < 2.8) & (x < 9.5), BROWN)
    put(main & (y > 4) & (x < 9) & (x > -16) & (z > 73) & (abs(z - (86.8 + 1.1 * (x + 3))) < 4.2), BROWN)
    settle()
    put(right & (x > -24.5) & (z < 56), SKIN)  # thumb
    for p, r in (((11, -17, 63), (7.5, 6, 8)), ((-13, -9, 65), (4, 5, 5)), ((20, -3, 64), (4, 6, 5)), ((-13, 9, 65), (4, 5, 5)), ((2, 16, 65), (4.5, 5, 5)), ((16, 14, 65), (4.5, 5, 5))):
        put(main & near(p, r), BONE)
    put(legs, CLOTH)
    put(legs & (z < 39), IRON)
    put(legs & (z < 26) & (((x > 0) & (y > 9)) | ((x < 0) & (y > -4))), WRAP)
    put(legs & (z < 12), LEATHER)
    put(legs & (z < 2.4), DARK)
    spikes(~crest & ((z > 90) & (z < 116.5) & (x > 14) & (y > 0) | right | legs | (main & (x > 27)) | (main & (z < 60))), BONE)
    put(comp == 2, 0xE9DFB8)
    put(comp == 3, BONE)
    put(np.isin(comp, (4, 5, 7, 8, 10)), BRASS)
    put(comp == 4, BROWN)
    put(np.isin(comp, (6, 9)), TEAM + 0xC8C8C8)
    put(comp >= 15, BONE)
    for eye in ((6.2, -17, 117.3), (14.6, -15.5, 116.8)):
        put(main & near(eye, (1.9, 3, 0.95)), 0xFFC21E)
else:
    main, skirt, legs = comp == 0, comp == 1, comp == 3
    head = main & (z > 119)
    put(main & (z > 104) & (z < 126) & (y < 12) & (abs(x) < 10.5) & (z > 111 - 0.6 * (y + 8)), CLOTH)
    put(main & (z > 118) & (y > 5), CLOTH)
    arm = main & (abs(x) > 14)
    put(arm & (z < 89), WRAP)
    put(arm & (z < 77.5), SKIN)
    put(head & (z > 124) & (y > 1), 0x3B2A20)  # hair
    put(head & (y < 1.5) & (abs(x) < 9), BONE)
    settle()
    put(main & (z > 130) & (abs(x + 0.5) > 6.5), 0x6A5846)
    put(main & (z > 141) & (abs(x + 0.5) > 6.5), BONE)
    for eye in ((-4.3, -4, 128.8), (3.2, -4, 128.8)):
        put(main & near(eye, (1.9, 3, 1.5)), GLOW)
    grey = np.array([0xEEEEEE, 0xD2D2D2])[(z < 82).astype(int)]
    put(skirt, 0)
    colour[skirt] = TEAM + grey[skirt]
    put(comp == 2, BONE)
    out = np.linalg.norm(np.cross(C - np.array([15, -7, 74.5]), np.array([0.8, -0.55, 0.25]) / np.linalg.norm([0.8, -0.55, 0.25])), axis=1)
    put(comp == 4, WOOD)
    put((comp == 4) & (out > 11.2), BRASS)
    put((comp == 4) & (out < 3.4), BRASS)
    put(comp == 6, BONE)
    put(np.isin(comp, (5, 7, 8, 9, 10, 11, 17, 13, 18, 20, 21, 22, 23, 24, 25, 26, 27, 32, 33)), BRASS)
    put(np.isin(comp, (12, 14, 15)), STEEL)
    put(np.isin(comp, (16, 19)), LEATHER)
    put(comp >= 28, BONE)
    put(np.isin(comp, (32, 33)), BRASS)
    put(legs, BROWN)
    put(legs & (z < 33.5), LEATHER)
    put(legs & (z < 29.5), WRAP)
    put(legs & (z < 12.5), LEATHER)
    put(legs & (z < 2.4), DARK)

# ---- weights: Blender's own, worked out on a sealed copy of the body and carried over
bpy.ops.wm.read_factory_settings(use_empty=True)
flesh = np.isin(comp, (0, 1) if who == 'grom' else (0, 3))
proxy = bpy.data.meshes.new('proxy')
proxy.from_pydata(P.tolist(), [], T[flesh].tolist())
# Chest and legs are separate shells that don't touch under the belt: a plug joins them.
wide, bottom, top = (10, 46, 80) if who == 'grom' else (8.5, 68, 94)
b = bmesh.new()
b.from_mesh(proxy)
bmesh.ops.create_cone(b, cap_ends=True, segments=16, radius1=wide, radius2=wide * 0.85, depth=top - bottom, matrix=Matrix.Translation((J['hips'][0], J['hips'][1], (bottom + top) / 2)))
for side in 'LR':  # and so may the boots be
    for a, c in (('Up', 'Leg'), ('Leg', 'Foot'), ('Foot', 'Toe')):
        a, c = Vector(J[side + a]), Vector(J[side + c])
        bmesh.ops.create_cone(b, cap_ends=True, segments=10, radius1=2.4, radius2=2.4, depth=(c - a).length, matrix=Matrix.Translation((a + c) / 2) @ (c - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
b.to_mesh(proxy)
b.free()
hull = show(proxy, 'proxy')
solid = hull.modifiers.new('Seal', 'REMESH')
solid.mode, solid.voxel_size = 'VOXEL', 1.1
sealed = bpy.data.meshes.new_from_object(hull.evaluated_get(bpy.context.evaluated_depsgraph_get()))
hull.modifiers.clear()
# Only the body itself: bubbles inside it and loose bits leave the weights without a solution.
shell = np.array([p.vertices[:] for p in sealed.polygons])
island = pieces(len(sealed.vertices), shell)
size = np.array([np.ptp(np.array([sealed.vertices[i].co[:] for i in np.unique(shell[island == k])]), axis=0).max() for k in range(min(20, island.max() + 1))])
print('  proxy: islands of', size.round())
b = bmesh.new()
b.from_mesh(sealed)
b.faces.ensure_lookup_table()
bmesh.ops.delete(b, geom=[b.faces[i] for i in np.flatnonzero(island != 0)], context='FACES')
bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS')
b.to_mesh(sealed)
b.free()
hull.data = sealed


def skeleton(joints, name, scale=lambda p: p):
    data = bpy.data.armatures.new(name)
    rig = show(data, name)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for n, (parent, a, c) in BONES.items():
        e = data.edit_bones.new(n)
        e.head, e.tail = scale(joints[a]), scale(joints[c])
        if parent:
            e.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


draft = skeleton(J, 'Draft')
hull.select_set(True)
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
W0 = np.zeros((len(sealed.vertices), len(NAMES)))
slot = {g.index: NAMES.index(g.name) for g in hull.vertex_groups}
for v in sealed.vertices:
    for g in v.groups:
        W0[v.index, slot[g.group]] = g.weight
bare = W0.sum(1) < 1e-4
assert bare.mean() < 0.02, f'{bare.mean():.0%} of the body has no weights'
sealed.calc_loop_triangles()
tris = np.array([t.vertices[:] for t in sealed.loop_triangles])
S0 = np.array([v.co[:] for v in sealed.vertices])
tris = tris[~bare[tris].any(1)]
tree = BVHTree.FromPolygons(S0.tolist(), tris.tolist())
W = np.zeros((len(P), len(NAMES)))
for i, p in enumerate(P):
    at, _, k, _ = tree.find_nearest(Vector(p))
    q = S0[tris[k]]
    u = np.clip(np.linalg.lstsq(np.vstack([q.T, np.ones(3)]), np.append(np.array(at), 1), rcond=None)[0], 0, 1)
    W[i] = u @ W0[tris[k]]
W /= W.sum(1, keepdims=True)


def only(where, **share):
    """Whole pieces that follow the given bones."""
    i = np.unique(T[where])
    W[i] = 0
    for n, k in share.items():
        W[i, NAMES.index(n)] = k


def cloth(where, top, bottom):
    """Hangs from the hips and swings with both thighs, each side with its own."""
    i = np.unique(T[where])
    swing = ramp(P[i, 2], top, bottom) * 0.8
    middle = (P[i] - J['hips']) @ np.array([math.cos(math.radians(-TURN)), math.sin(math.radians(-TURN)), 0])
    left = ramp(middle, -9, 9)
    W[i] = 0
    W[i, NAMES.index('Hips')] = 1 - swing
    W[i, NAMES.index('LeftUpLeg')] = swing * left
    W[i, NAMES.index('RightUpLeg')] = swing * (1 - left)


# The head is stiff from the jaw up, whatever the hair and the horns are near to.
hard = main & (z > (110 if who == 'grom' else 123)) & ((abs(x - 6) < 12) | (z > 126) if who == 'grom' else (y < 9) | (z > 126))
if who == 'grom':
    hard &= ~((x > 14) & (y > 2) & (z < 117))
only(hard, Head=1)
for k in range(2, comp.max() + 1):  # small gear doesn't bend: it takes the average of the body under it
    i = np.unique(T[comp == k])
    if len(i) and not (who == 'zul' and k == 3):
        W[i] = W[i].mean(0)
if who == 'grom':
    cloth(np.isin(comp, (6, 9)), 60, 38)
    only(np.isin(comp, (2, 7, 8, 10)), Head=1)
    only(comp == 3, Hips=1)
    i = np.unique(T[main & (z < 71) & (x > -21) & (x < 27)])
    i = i[W[i][:, [NAMES.index('RightHand'), NAMES.index('RightForeArm')]].sum(1) < 0.5]  # his thumb is next to the hip plate
    W[i] = 0
    W[i, NAMES.index('Hips')] = 1
else:
    cloth(skirt, 78, 42)
    only(np.isin(comp, (4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 17, 24, 26, 32, 33)), Hips=1)
    only(comp == 2, LeftArm=0.55, Spine=0.45)
    only(np.isin(comp, (16, 18, 19)), LeftArm=1)
    only(np.isin(comp, (11, 20, 21, 22, 23)) | (comp >= 28) & (comp < 32), Head=1)


# ---- neutral stance: facing forwards, legs under the hips. Each bone moves as a whole and the skin follows.
def rot(axis, degrees):
    return np.array(Matrix.Rotation(math.radians(degrees), 3, axis))


def between(a, b_):
    return np.array(Vector(a).rotation_difference(Vector(b_)).to_matrix())


move = {}


def set_bone(name, r, joint, to):
    move[name] = (r, np.asarray(to) - r @ J[joint])


def at(name, joint):
    r, t = move[name]
    return r @ J[joint] + t


facing = rot('Z', TURN)
set_bone('Hips', facing, 'hips', (0, 0, J['hips'][2]))
chest = rot('Z', TWIST) @ facing
set_bone('Spine', chest, 'waist', at('Hips', 'waist') * np.array([0, 0.5, 1]))
set_bone('Head', rot('Z', NOD) @ chest, 'neck', at('Spine', 'neck') * np.array([0.3, 1, 1]))
for side, s in (('Left', 'L'), ('Right', 'R')):
    for n, j in ((f'{side}Arm', f'{s}Arm'), (f'{side}ForeArm', f'{s}Fore'), (f'{side}Hand', f'{s}Hand')):
        set_bone(n, chest, j, at('Spine', j))
    sign = 1 if s == 'L' else -1
    hip = at('Hips', f'{s}Up')
    thigh, shin = (np.linalg.norm(J[f'{s}{b_}'] - J[f'{s}{a}']) for a, b_ in (('Up', 'Leg'), ('Leg', 'Foot')))
    knee = np.array([(hip[0] + sign * STANCE) / 2, hip[1] - 2.5, 0])
    knee[2] = hip[2] - math.sqrt(thigh ** 2 - (knee[0] - hip[0]) ** 2 - 2.5 ** 2)
    ankle = np.array([sign * STANCE, hip[1] + 1, 0])
    ankle[2] = knee[2] - math.sqrt(shin ** 2 - (ankle[0] - knee[0]) ** 2 - 3.5 ** 2)
    set_bone(f'{side}UpLeg', between(facing @ (J[f'{s}Leg'] - J[f'{s}Up']), knee - hip) @ facing, f'{s}Up', hip)
    set_bone(f'{side}Leg', between(facing @ (J[f'{s}Foot'] - J[f'{s}Leg']), ankle - knee) @ facing, f'{s}Leg', knee)
    toe = J[f'{s}Toe'] - J[f'{s}Foot']
    yaw = math.degrees(math.atan2(-toe[0], -toe[1]))  # from pointing at -Y
    set_bone(f'{side}Foot', rot('Z', yaw + sign * 9), f'{s}Foot', ankle)

posed = np.zeros_like(P)
for i, n in enumerate(NAMES):
    r, t = move[n]
    posed += W[:, i:i + 1] * (P @ r.T + t)
# Both soles on the ground: the body comes down onto the lower one, and the other foot is brought level with it.
soles = {}
for side in ('Left', 'Right'):
    i = W[:, NAMES.index(f'{side}Foot')] > 0.9
    soles[side] = posed[i, 2].min()
    print(f'  {side} foot: {i.sum()} points, sole at {soles[side]:.1f}')
low = min(soles.values())
for side, sole in soles.items():
    k = W[:, [NAMES.index(f'{side}Foot'), NAMES.index(f'{side}Leg')]] @ np.array([1, 0.5])
    posed[:, 2] -= k * (sole - low)
posed[:, 2] -= low
joint = {}
for n, (_, a, c) in BONES.items():
    joint.setdefault(a, at(n, a))
    joint.setdefault(c, at(n, c))
for n, (_, a, _) in BONES.items():
    joint[a] = at(n, a)
for side, s in (('Left', 'L'), ('Right', 'R')):
    joint[f'{s}Foot'][2] -= soles[side] - low
    joint[f'{s}Toe'][2] -= soles[side] - low
for p in joint.values():
    p[2] -= low

points, faces, tint, weights = posed, T, colour, W
if who == 'grom':
    # The axe, whole again with a new shaft, hangs across his back with the blades up.
    fa = F[axe]
    used, inverse = np.unique(fa, return_inverse=True)
    fa = inverse.reshape(-1, 3)
    va = V[used]
    along = (va - AXE_A) @ AXIS
    # Its own directions: along the shaft, along the blades, and across them.
    blades = va[along < -4] - va[along < -4].mean(0)
    flat = blades - np.outer(blades @ AXIS, AXIS)
    edge = np.linalg.svd(flat, full_matrices=False)[2][0]
    frame = np.stack([AXIS, edge, np.cross(AXIS, edge)])
    local = (va - AXE_A) @ frame.T
    ca = local[fa].mean(1)
    shade = np.full(len(fa), WOOD)
    radius = np.hypot(ca[:, 1], ca[:, 2])
    shade[(ca[:, 0] < -4) & (radius > 5.5)] = STEEL
    shade[(ca[:, 0] < -4) & (radius > 24)] = 0xC9D0D4
    shade[(ca[:, 0] < -37)] = np.where(radius[ca[:, 0] < -37] < 9, BONE, shade[ca[:, 0] < -37])
    shade[(ca[:, 0] > 73)] = BONE
    shade[(ca[:, 0] > -11) & (ca[:, 0] < 14)] = LEATHER
    shade[np.isin(part[axe], (11, 12, 13, 14))] = GLOW
    ring = [(math.cos(k * math.pi / 4) * 2.6, math.sin(k * math.pi / 4) * 2.6) for k in range(8)]
    rod = np.array([(t, *p) for t in (-20, 76) for p in ring])
    rf = [t for k in range(8) for t in ((k, (k + 1) % 8, 8 + k), ((k + 1) % 8, 8 + (k + 1) % 8, 8 + k))]
    local = np.vstack([local, rod])
    fa = np.vstack([fa, np.array(rf) + len(va)])
    shade = np.concatenate([shade, np.full(len(rf), WOOD)])
    size, angle = 0.72, math.radians(52)
    down = np.array([math.cos(angle), 0, -math.sin(angle)])  # from the blades, behind his right shoulder, to his left hip
    wide = np.array([math.sin(angle), 0, math.cos(angle)])
    local[:, 0] -= 18
    back = np.array([0, posed[(abs(posed[:, 0]) < 14) & (abs(posed[:, 2] - joint['waist'][2] - 20) < 16), 1].max() + 2.2, joint['waist'][2] + 17])
    hung = back + size * (np.outer(local[:, 0], down) + np.outer(local[:, 1], wide) + np.outer(local[:, 2], np.cross(down, wide)))
    stiff = np.zeros((len(hung), len(NAMES)))
    stiff[:, NAMES.index('Spine')] = 1
    points, faces = np.vstack([posed, hung]), np.vstack([T, fa + len(posed)])
    tint, weights = np.concatenate([tint, shade]), np.vstack([weights, stiff])


# ---- the final mesh
def place(p):
    """Source coordinates to scene coordinates: turn to face +X and scale."""
    return (-p[1] * SCALE, p[0] * SCALE, p[2] * SCALE)


def linear(c):
    v = np.array([(c >> s & 255) / 255 for s in (16, 8, 0)])
    return (*np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4), 1)


bpy.ops.wm.read_factory_settings(use_empty=True)
mesh = bpy.data.meshes.new(who.capitalize())
mesh.from_pydata([place(p) for p in points], [], faces.tolist())
for name in ('Uniform', 'Team'):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Metallic'].default_value, p.inputs['Roughness'].default_value, p.inputs['Base Color'].default_value = 0, 0.85, (1, 1, 1, 1)
    mesh.materials.append(m)
attr = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
mesh.color_attributes.active_color = attr
palette = {int(c): linear(int(c) & 0xFFFFFF) for c in np.unique(tint)}
for p in mesh.polygons:
    p.material_index = int(tint[p.index] >= TEAM)
    for i in p.loop_indices:
        attr.data[i].color = palette[int(tint[p.index])]
body = show(mesh, who.capitalize())

# ---- portrait
scene = bpy.context.scene
team = np.array(linear(TEAM_PREVIEW))
for p in mesh.polygons:
    if p.material_index:
        for i in p.loop_indices:
            attr.data[i].color = team * np.array(palette[int(tint[p.index])])
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light, scene.display.shading.color_type, scene.display.shading.show_cavity = 'STUDIO', 'VERTEX', True
scene.view_settings.view_transform, scene.view_settings.exposure = 'Standard', 0.35
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 360
scene.render.image_settings.file_format, scene.render.image_settings.quality = 'WEBP', 88
lens = bpy.data.cameras.new('Portrait')
lens.type, lens.ortho_scale = 'ORTHO', 0.98
camera = show(lens, 'Portrait')
toward = Vector((1, 0.42, 0.1)).normalized()
camera.location = Vector((0, 0, 1.47)) + toward * 5
camera.rotation_euler = (-toward).to_track_quat('-Z', 'Y').to_euler()
scene.camera = camera
scene.render.filepath = os.path.abspath(portrait)
bpy.ops.render.render(write_still=True)
bpy.data.objects.remove(camera)
for p in mesh.polygons:
    if p.material_index:
        for i in p.loop_indices:
            attr.data[i].color = palette[int(tint[p.index])]

# ---- skeleton
rig = skeleton(joint, 'Rig', place)
rig.show_in_front = True
groups = [body.vertex_groups.new(name=n) for n in NAMES]
for i, w in enumerate(weights):
    top = np.argsort(-w)[:4]  # what the game uses
    for k in top:
        if w[k] > 0.01:
            groups[k].add([i], w[k] / w[top].sum(), 'REPLACE')
mesh.validate(verbose=False)
body.parent = rig
body.modifiers.new('Rig', 'ARMATURE').object = rig
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend), compress=True)
# No normals: the game shades every triangle flat, like the rest of its models.
bpy.ops.export_scene.gltf(filepath=os.path.abspath(glb), export_format='GLB', export_normals=False, export_texcoords=False,
                          export_vertex_color='ACTIVE', export_animations=False, export_yup=True)
for n in ('hips', 'waist', 'neck', 'RArm', 'RFore', 'RHand', 'LArm', 'LFore', 'LHand', 'RUp', 'RLeg', 'RFoot', 'LFoot'):
    print(' ', n, np.round(place(joint[n]), 3))
print(f'OK {len(points)} vertices, {len(mesh.polygons)} triangles, {len(BONES)} bones')
