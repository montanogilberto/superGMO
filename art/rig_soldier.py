"""Adds bones and colours to the soldier and exports him for the game.

blender -b --factory-startup --python-exit-code 1 --python art/rig_soldier.py -- <soldier.3mf> client/src/assets/soldier.glb art/soldier.blend

The 3MF is 20 loose grey parts, facing -Y, 150 units tall. The result is one skinned mesh facing +X, 1.75 units tall,
with two materials: "Uniform" (vertex colours) and "Team" (the vest, tinted by the game with the player's colour).
"""
import re
import sys
import zipfile

import bpy

source, glb, blend = sys.argv[sys.argv.index('--') + 1:]
SCALE = 1.75 / 150


def place(p):
    """Source coordinates to scene coordinates: turn to face +X and scale."""
    return (-p[1] * SCALE, p[0] * SCALE, p[2] * SCALE)


def ramp(v, a, b):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---- bones: name -> (parent, head, tail), in source coordinates. Mixamo names, so its animations can be retargeted later.
BONES = {
    'Hips': (None, (0, 1, 78), (0, 1.5, 87)),
    'Spine': ('Hips', (0, 1.5, 87), (0, 2, 122)),
    'Head': ('Spine', (0.6, 1, 124), (0.6, 0, 150)),
}
for side, s in (('Left', 1), ('Right', -1)):
    BONES[f'{side}Arm'] = ('Spine', (15.5 * s, 3, 113), (19.5 * s, 3, 95))
    BONES[f'{side}ForeArm'] = (f'{side}Arm', (19.5 * s, 3, 95), (21 * s, -4.5, 75))
    BONES[f'{side}Hand'] = (f'{side}ForeArm', (21 * s, -4.5, 75), (19 * s, -8, 61))
    BONES[f'{side}UpLeg'] = ('Hips', (7 * s, 1, 76), (7.7 * s, 2.5, 41))
    BONES[f'{side}Leg'] = (f'{side}UpLeg', (7.7 * s, 2.5, 41), (8.5 * s, 3.5, 13))
    BONES[f'{side}Foot'] = (f'{side}Leg', (8.5 * s, 3.5, 13), (10 * s, -12, 3))


# ---- weights: rigid gear follows one bone, cloth blends across the joints.
def rigid(bone):
    return lambda x, y, z: {bone: 1}


def sleeve(side):
    def w(x, y, z):
        up = ramp(z, 90, 100)
        return {f'{side}Arm': up, f'{side}ForeArm': 1 - up}
    return w


def shoulder(side):
    def w(x, y, z):
        arm = ramp(abs(x), 12, 17) * ramp(z, 103, 111)
        return {f'{side}Arm': arm, 'Spine': 1 - arm}
    return w


def trousers(x, y, z):
    hips = ramp(z, 60, 78)
    left = ramp(x, -3, 3) if z > 44 else float(x > 0)
    shin = 1 - ramp(z, 36, 46)
    out = {'Hips': hips}
    for side, k in (('Left', left), ('Right', 1 - left)):
        out[f'{side}UpLeg'] = (1 - hips) * k * (1 - shin)
        out[f'{side}Leg'] = (1 - hips) * k * shin
    return out


def hem(x, y, z):
    up = ramp(z, 83, 87)
    return {'Spine': up, 'Hips': 1 - up}


# ---- colours, given the centre of a triangle.
def flat(c):
    return lambda x, y, z: c


CLOTH, GEAR, DARK, BOOT = 0x59683F, 0x3E4630, 0x22282A, 0x2E241C
SKIN, HAIR, FRAME = 0xD9A27A, 0x2B1D14, 0x15181B


def head(x, y, z):
    off = abs(x - 0.9)  # the face is slightly off centre
    rim = 133.8 < z < 138.2 and y < -9.9 and not (off < 1.9 and z < 136.4)
    temple = 136.1 < z < 137.6 and off > 5.6 and -10.5 < y < 0.8
    if rim or temple:
        return FRAME
    if z > 143.2 or (z > 137.4 and y > -4) or (z > 130 and y > 2.2):
        return HAIR
    return SKIN


# In file order: name, weights, colour (None = team colour).
PARTS = [
    ('trousers', trousers, flat(CLOTH)),
    ('sleeve L', sleeve('Left'), flat(CLOTH)),
    ('sleeve R', sleeve('Right'), flat(CLOTH)),
    ('boot L', rigid('LeftFoot'), flat(BOOT)),
    ('pouch L', rigid('Hips'), flat(GEAR)),
    ('hand L', rigid('LeftHand'), flat(SKIN)),
    ('pouch R', rigid('Spine'), flat(GEAR)),
    ('shoulder L', shoulder('Left'), flat(CLOTH)),
    ('shoulder R', shoulder('Right'), flat(CLOTH)),
    ('radio', rigid('Spine'), flat(DARK)),
    ('shirt hem', hem, flat(CLOTH)),
    ('antenna', rigid('Spine'), flat(DARK)),
    ('boot R', rigid('RightFoot'), flat(BOOT)),
    ('vest', rigid('Spine'), None),
    ('head', rigid('Head'), head),
    ('magazines', rigid('Spine'), flat(GEAR)),
    ('collar', rigid('Spine'), flat(CLOTH)),
    ('hand R', rigid('RightHand'), flat(SKIN)),
    ('belt', rigid('Hips'), flat(DARK)),
    ('holster', rigid('Hips'), flat(DARK)),
]


def linear(c):
    out = []
    for shift in (16, 8, 0):
        v = ((c >> shift) & 255) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


# ---- read
xml = zipfile.ZipFile(source).read('3D/3DModel.model').decode()
meshes = []
for o in re.findall(r'<object\b.*?</object>', xml, re.S):
    v = [tuple(map(float, p)) for p in re.findall(r'<vertex\s+x="([^"]+)"\s+y="([^"]+)"\s+z="([^"]+)"', o)]
    f = [tuple(map(int, t)) for t in re.findall(r'<triangle\s+v1="(\d+)"\s+v2="(\d+)"\s+v3="(\d+)"', o)]
    if v:
        meshes.append((v, f))
assert len(meshes) == len(PARTS), f'expected {len(PARTS)} parts, found {len(meshes)}: this script is made for one model'

# ---- build one mesh
verts, faces, weights, colours, team = [], [], [], [], []
for (v, f), (_, weigh, colour) in zip(meshes, PARTS):
    base = len(verts)
    verts += [place(p) for p in v]
    weights += [weigh(*p) for p in v]
    for t in f:
        centre = [sum(v[i][k] for i in t) / 3 for k in range(3)]
        faces.append(tuple(base + i for i in t))
        team.append(colour is None)
        colours.append((1, 1, 1, 1) if colour is None else linear(colour(*centre)))

bpy.ops.wm.read_factory_settings(use_empty=True)
mesh = bpy.data.meshes.new('Soldier')
mesh.from_pydata(verts, [], faces)
for name, metal, rough in (('Uniform', 0, 0.85), ('Team', 0, 0.75)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Base Color'].default_value = (1, 1, 1, 1)
    mesh.materials.append(m)
attr = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
mesh.color_attributes.active_color = attr
for p in mesh.polygons:
    p.material_index = int(team[p.index])
    for i in p.loop_indices:
        attr.data[i].color = colours[p.index]

mesh.validate(verbose=False)  # the source has a few duplicate triangles

soldier = bpy.data.objects.new('Soldier', mesh)
bpy.context.collection.objects.link(soldier)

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

groups = {n: soldier.vertex_groups.new(name=n) for n in BONES}
for i, w in enumerate(weights):
    assert abs(sum(w.values()) - 1) < 1e-6
    for n, k in w.items():
        if k > 0.001:
            groups[n].add([i], k, 'REPLACE')
soldier.parent = rig
soldier.modifiers.new('Rig', 'ARMATURE').object = rig

bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
# No normals: the game shades every triangle flat, like the rest of its models.
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_normals=False, export_texcoords=False,
                          export_vertex_color='ACTIVE', export_animations=False, export_yup=True)
print(f'OK {len(verts)} vertices, {len(mesh.polygons)} of {len(faces)} triangles, {len(BONES)} bones')
