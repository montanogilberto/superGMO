"""Adds bones and colours to Gilbertito Soldier (player 2) and exports him for the game.

blender -b --factory-startup --python-exit-code 1 --python art/rig_gilbertito.py -- tools/models/gilbertito-soldier.3mf client/src/assets/gilbertito.glb art/gilbertito.blend

The 3MF is a printable figurine in 6 smooth objects (370,000 triangles), facing -Y, on a round base. The base is left out and the rest
is simplified to about 30,000 triangles. Bones, materials and axes are those of rig_soldier.py, so both characters share the game's animation code.
"""
import re
import sys
import zipfile

import bpy

source, glb, blend = sys.argv[sys.argv.index('--') + 1:]
CENTRE = 128  # middle of the print bed
FLOOR = 4.5  # soles; the base reaches a little higher
SCALE = 1.75 / (150.5 - FLOOR)


def place(p):
    """Source coordinates (already centred) to scene coordinates: turn to face +X and scale."""
    return (-p[1] * SCALE, p[0] * SCALE, (p[2] - FLOOR) * SCALE)


def ramp(v, a, b):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---- bones: name -> (parent, head, tail), in source coordinates.
BONES = {
    'Hips': (None, (0, 1, 66), (0, 1, 75)),
    'Spine': ('Hips', (0, 1, 75), (0, 1, 106)),
    'Head': ('Spine', (0, 0, 107), (0, 0, 150)),
}
for side, s in (('Left', 1), ('Right', -1)):
    BONES[f'{side}Arm'] = ('Spine', (22 * s, 1, 99), (29 * s, 0.5, 79))
    BONES[f'{side}ForeArm'] = (f'{side}Arm', (29 * s, 0.5, 79), (28.5 * s, -3, 64))
    BONES[f'{side}Hand'] = (f'{side}ForeArm', (28.5 * s, -3, 64), (28 * s, -5, 49))
    BONES[f'{side}UpLeg'] = ('Hips', (12 * s, 1, 60), (12 * s, 0, 42))
    BONES[f'{side}Leg'] = (f'{side}UpLeg', (12 * s, 0, 42), (13 * s, 5, 13))
    BONES[f'{side}Foot'] = (f'{side}Leg', (13 * s, 5, 13), (14 * s, -20, 7))


# ---- weights. The overalls are one piece and the arms touch the body, so one rule covers everything soft or strapped on.
def body(x, y, z):
    side, off = ('Left' if x > 0 else 'Right'), abs(x)
    inner, outer = (21.3, 22.5) if z < 77 else (20.5, 23) if z < 88 else (20.5 - (z - 88) * 0.3, 23)
    arm = ramp(off, inner, outer) if z > 59.5 else 0
    fore = 1 - ramp(z, 73, 85)
    spine = ramp(z, 67, 78)
    leg = 1 - ramp(z, 49, 65)
    shin = 1 - ramp(z, 37, 47)
    left = ramp(x, -2.5, 2.5) if z > 49 else float(x > 0)
    out = {f'{side}Arm': arm * (1 - fore), f'{side}ForeArm': arm * fore, 'Spine': (1 - arm) * spine, 'Hips': (1 - arm) * (1 - spine) * (1 - leg)}
    for s, k in (('Left', left), ('Right', 1 - left)):
        out[f'{s}UpLeg'] = (1 - arm) * (1 - spine) * leg * k * (1 - shin)
        out[f'{s}Leg'] = (1 - arm) * (1 - spine) * leg * k * shin
    return out


def rigid(bone):
    return lambda x, y, z: {bone: 1}


def by_side(bone):
    return lambda x, y, z: {f"{'Left' if x > 0 else 'Right'}{bone}": 1}


def boot(x, y, z):
    side, up = ('Left' if x > 0 else 'Right'), ramp(z, 10, 17)
    return {f'{side}Leg': up, f'{side}Foot': 1 - up}


def gear_piece(cx, cz):
    """Boots, knee pads, gloves, belt and vest are separate pieces of one object. Tells which one, from the centre of its bounds."""
    return 'glove' if abs(cx) > 25 else 'boot' if cz < 30 else 'pad' if cz < 50 else 'belt' if cz < 75 else 'vest'


GEAR_WEIGHTS = {
    'boot': boot, 'pad': body, 'glove': by_side('Hand'), 'belt': rigid('Hips'),
    # The straps around the sleeves are joined to the vest. They go with the arms; what joins them (SEAM) is left out.
    'vest': lambda x, y, z: body(x, y, z) if abs(x) > 21.7 else {'Spine': 1},
}
SEAM = (20.9, 22.5)


# ---- colours, given the centre of a triangle (None = team colour).
CLOTH, PATCH, GEAR, DARK, GLOVE, BOOT = 0x77734A, 0x434D2C, 0x3E4630, 0x22282A, 0x33383A, 0x3A2A1E
SKIN, HAIR, FRAME = 0xE0AC84, 0x2B1D14, 0x15181B


def flat(c):
    return lambda x, y, z: c


def vest_colour(x, y, z):
    if abs(x) > 20.8:
        return DARK  # straps around the sleeves
    return GEAR if y < -14.6 and z < 91 else None


GEAR_COLOURS = {
    'boot': flat(BOOT), 'pad': flat(DARK), 'glove': flat(GLOVE), 'vest': vest_colour,
    'belt': lambda x, y, z: GEAR if y < -13 and abs(x) > 9 else DARK,
}


def hair_colour(x, y, z):
    return FRAME if y < -4.6 and 118 < z < 130.8 else HAIR


# Object name -> weights and colour (by piece, for the gear), triangles to keep, how far to push outwards (mm).
PARTS = {
    'Uniform': (body, flat(CLOTH), 9000, 0),
    'Vest boots and gloves': (GEAR_WEIGHTS, GEAR_COLOURS, 11000, 0),
    'Head': (rigid('Head'), flat(SKIN), 2600, 0),
    'Hair and glasses': (rigid('Head'), hair_colour, 5000, 0),
    'Camouflage patches': (body, flat(PATCH), 3000, 0.25),
}


def linear(c):
    out = []
    for shift in (16, 8, 0):
        v = ((c >> shift) & 255) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


def pieces(points, polygons):
    """For every point, the centre (x, z) of the bounds of the connected piece it belongs to."""
    up = list(range(len(points)))

    def top(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    for p in polygons:
        for i in p[1:]:
            up[top(i)] = top(p[0])
    groups = {}
    for i in range(len(points)):
        groups.setdefault(top(i), []).append(points[i])
    centre = {k: tuple((min(p[a] for p in g) + max(p[a] for p in g)) / 2 for a in (0, 2)) for k, g in groups.items()}
    return [centre[top(i)] for i in range(len(points))]


# ---- read and simplify
bpy.ops.wm.read_factory_settings(use_empty=True)
xml = zipfile.ZipFile(source).read('3D/3dmodel.model').decode()
verts, faces, weights, colours, team = [], [], [], [], []
found = set()
for o in re.findall(r'<object\b.*?</object>', xml, re.S):
    name = re.search(r'\bname="([^"]*)"', o)[1]
    if name not in PARTS or '<mesh>' not in o:
        continue
    found.add(name)
    weigh, colour, keep, push = PARTS[name]
    v = [(float(x) - CENTRE, float(y) - CENTRE, float(z)) for x, y, z in re.findall(r'<vertex\s+x="([^"]+)"\s+y="([^"]+)"\s+z="([^"]+)"', o)]
    f = [tuple(map(int, t)) for t in re.findall(r'<triangle\s+v1="(\d+)"\s+v2="(\d+)"\s+v3="(\d+)"', o)]
    dense = bpy.data.meshes.new(name)
    dense.from_pydata(v, [], f)
    thing = bpy.data.objects.new(name, dense)
    bpy.context.collection.objects.link(thing)
    thing.modifiers.new('Simplify', 'DECIMATE').ratio = keep / len(f)
    light = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    base = len(verts)
    points = [tuple(p.co + p.normal * push) for p in light.vertices]
    verts += [place(p) for p in points]
    piece = [gear_piece(*c) for c in pieces(points, [tuple(p.vertices) for p in light.polygons])] if isinstance(weigh, dict) else None
    weights += [(weigh[piece[i]] if piece else weigh)(*p) for i, p in enumerate(points)]
    for p in light.polygons:
        kind = piece and piece[p.vertices[0]]
        if kind == 'vest' and any(SEAM[0] < abs(points[i][0]) < SEAM[1] for i in p.vertices):
            continue
        c = (colour[kind] if piece else colour)(*p.center)
        faces.append(tuple(base + i for i in p.vertices))
        team.append(c is None)
        colours.append((1, 1, 1, 1) if c is None else linear(c))
    bpy.data.objects.remove(thing)
    bpy.data.meshes.remove(dense)
    bpy.data.meshes.remove(light)
assert found == set(PARTS), f'missing objects: {set(PARTS) - found}'

# ---- build one mesh
mesh = bpy.data.meshes.new('Gilbertito')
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

mesh.validate(verbose=False)

figure = bpy.data.objects.new('Gilbertito', mesh)
bpy.context.collection.objects.link(figure)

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

groups = {n: figure.vertex_groups.new(name=n) for n in BONES}
for i, w in enumerate(weights):
    assert abs(sum(w.values()) - 1) < 1e-6
    for n, k in w.items():
        if k > 0.001:
            groups[n].add([i], k, 'REPLACE')
figure.parent = rig
figure.modifiers.new('Rig', 'ARMATURE').object = rig

bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
# No normals: the game shades every triangle flat, like the rest of its models.
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_normals=False, export_texcoords=False,
                          export_vertex_color='ACTIVE', export_animations=False, export_yup=True)
print(f'OK {len(verts)} vertices, {len(mesh.polygons)} of {len(faces)} triangles, {len(BONES)} bones')
