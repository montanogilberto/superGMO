"""Films the first part of the opening: orbit, NÉBULA, the burning city, the briefing, the weapons and the ten worlds. cinematic.py films the rest.

blender -b --factory-startup --python-exit-code 1 --python art/cinematic_story.py -- <folder for frames> [--shots 0,3] [--every 24] [--scale 50] [--save file.blend]

All the sets are built around the origin and each one is only shown in its own shots. The camera looks towards +X.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cinematic_kit import *  # noqa: E402,F403

ORBIT, NEBULA, CITY, BRIEF, FACES, GUN1, GUN2, GUN3, BEACH, FIRE, DESERT, SNOW, VOLCANO, FACTORY, OCEAN, ALIEN, SPACE, DOOR = range(18)
WORLD = 1.25
SECONDS = [5.0, 5.6, 4.0, 6.6, 3.0, 1.9, 1.9, 1.9] + [WORLD] * 9 + [4.4]
args = arguments(len(SECONDS))
SHOWN = {}  # object -> shots in which it is seen


def show(o, *shots):
    if o.name not in scene.collection.objects:
        link(o)
    SHOWN[o] = set(shots)
    return o


def copy(o, *shots, at=(0, 0, 0), turn=(0, 0, 0), scale=1.0):
    c = bpy.data.objects.new(o.name, o.data)
    c.location, c.rotation_euler = at, turn
    c.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    return show(c, *shots)


def box(bm, at, size, turn=None):
    v = bmesh.ops.create_cube(bm, size=1)['verts']
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ (turn or Matrix.Identity(4)) @ Matrix.Diagonal((*size, 1)), verts=v)


def tube(bm, at, r1, r2, depth, turn=None, sides=24):
    v = bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r1, radius2=r2, depth=depth)['verts']
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ (turn or Matrix.Identity(4)), verts=v)


def ball(bm, at, r, squash=1.0, detail=3):
    v = bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=r)['verts']
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ Matrix.Diagonal((1, 1, squash, 1)), verts=v)


def build(name, mat, make, flat=True):
    bm = bmesh.new()
    make(bm)
    return mesh_object(name, bm, mat, flat)


def ring(radius, thick, mat, sides=72):
    def make(bm):
        loops = []
        for i in range(sides):
            a = i / sides * 2 * pi
            loops.append([bm.verts.new((cos(a) * (radius + thick * cos(b)), sin(a) * (radius + thick * cos(b)), thick * sin(b))) for b in (0, pi / 2, pi, 3 * pi / 2)])
        for i in range(sides):
            for j in range(4):
                p, q = loops[i], loops[(i + 1) % sides]
                bm.faces.new((p[j], q[j], q[(j + 1) % 4], p[(j + 1) % 4]))
    return build('Ring', mat, make)


# ---------------------------------------------------------------- materials
SUNWARD = Vector((0.78, 0.52, 0.2)).normalized()  # over the edge of the Earth


def glowing(name, color, strength):
    return material(name, glow(color, strength))


METAL = material('Metal', solid((0.012, 0.013, 0.016), (0.06, 0.063, 0.072), 0.9, 0.42, 0.15))
METAL.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.7
HULL = material('Hull', solid((0.008, 0.008, 0.011), (0.045, 0.045, 0.055), 0.4, 0.5))
GOLD = material('Foil', solid((0.35, 0.2, 0.05), (0.7, 0.45, 0.14), 4, 0.3, 0.6))
PANEL = material('Panel', solid((0.01, 0.03, 0.14), (0.03, 0.08, 0.34), 3, 0.25))
STONE = material('Stone', solid((0.09, 0.055, 0.03), (0.4, 0.27, 0.15), 1.2))
LAMP = glowing('Red lamp', (1, 0.05, 0.01), 26)
VIOLET = glowing('Violet', (0.5, 0.08, 1), 24)
CYAN = glowing('Cyan', (0.08, 0.55, 1), 5)
CYAN_SOFT = glowing('Cyan soft', (0.05, 0.4, 1), 1.1)
ORANGE = glowing('Orange', (1, 0.25, 0.03), 16)
GREEN = glowing('Green', (0.08, 1, 0.2), 1.3)
CORE = glowing('Core', (1, 0.62, 0.12), 20)
WHITE = glowing('White', (0.8, 0.9, 1), 10)
SMOKE = material('Smoke', smoke)
SMOKE.surface_render_method = 'BLENDED'


def fire(n, bsdf, links):
    smoke(n, bsdf, links)
    color = bsdf.inputs['Base Color'].links[0].from_socket
    links.new(color, bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 2.4


FLAME = material('Flame', fire)
FLAME.surface_render_method = 'BLENDED'


def windows(on, colors, strength, wall):
    """Lit windows over any box, from its position in the world."""
    def make(n, bsdf, links):
        geo = n('ShaderNodeNewGeometry')
        p, q = (n('ShaderNodeSeparateXYZ', {0: geo.outputs[k]}) for k in ('Position', 'Normal'))
        u = n.math('DIVIDE', n.math('ADD', p.outputs[0], p.outputs[1]), 1.15)
        v = n.math('DIVIDE', p.outputs[2], 1.7)
        cell = n('ShaderNodeCombineXYZ', {0: n.math('FLOOR', u), 1: n.math('FLOOR', v)}).outputs[0]
        white = n('ShaderNodeTexWhiteNoise', {'Vector': cell})
        lit = n.math('GREATER_THAN', white.outputs[0], 1 - on)
        for x, a, b in ((u, 0.2, 0.8), (v, 0.25, 0.75)):
            f = n.math('FRACT', x)
            lit = n.math('MULTIPLY', lit, n.math('MULTIPLY', n.math('GREATER_THAN', f, a), n.math('LESS_THAN', f, b)))
        lit = n.math('MULTIPLY', lit, n.math('LESS_THAN', n.math('ABSOLUTE', q.outputs[2]), 0.5))
        tone = n('ShaderNodeSeparateXYZ', {0: white.outputs[1]}).outputs[1]
        links.new(n.ramp(tone, (0.0, colors[0]), (1.0, colors[1])), bsdf.inputs['Emission Color'])
        links.new(n.math('MULTIPLY', lit, n.math('MULTIPLY', n.math('ADD', tone, 0.25), strength)), bsdf.inputs['Emission Strength'])
        bsdf.inputs['Base Color'].default_value = (*wall, 1)
        bsdf.inputs['Roughness'].default_value = 0.35
    return make


def ground(low, high, scale, rough, wet=0.0, bump=0.6, lava=None):
    def make(n, bsdf, links):
        c = n('ShaderNodeTexCoord').outputs['Object']
        fine = n.noise(c, scale, 9, 0.65)
        links.new(n.ramp(fine, (0.3, low), (0.72, high)), bsdf.inputs['Base Color'])
        links.new(n.ramp(n.noise(c, 0.4, 4), (0.4, rough - wet), (0.55, rough)), bsdf.inputs['Roughness'])
        links.new(n('ShaderNodeBump', {'Height': fine, 'Strength': bump, 'Distance': 0.12}).outputs[0], bsdf.inputs['Normal'])
        if lava:
            cracks = n('ShaderNodeTexVoronoi', {'Vector': n('ShaderNodeVectorMath', {0: c, 1: n('ShaderNodeTexNoise', {'Vector': c, 'Scale': 0.3}).outputs[1]}, operation='ADD').outputs[0], 'Scale': lava}, feature='DISTANCE_TO_EDGE').outputs[0]
            bsdf.inputs['Emission Color'].default_value = (1, 0.16, 0.012, 1)
            links.new(n.ramp(cracks, (0.0, 6.0), (0.036, 0.0)), bsdf.inputs['Emission Strength'])
    return make


def sea(n, bsdf, links):
    c = n('ShaderNodeTexCoord').outputs['Object']
    bsdf.inputs['Base Color'].default_value = (0.004, 0.03, 0.04, 1)
    bsdf.inputs['Roughness'].default_value = 0.08
    links.new(n('ShaderNodeBump', {'Height': n.math('ADD', n.noise(c, 0.7, 8, 0.6), n.math('MULTIPLY', n.noise(c, 0.12, 3), 3.0)), 'Strength': 0.8, 'Distance': 0.5}).outputs[0], bsdf.inputs['Normal'])


# ---------------------------------------------------------------- orbit and the fleet
IN_ORBIT = (ORBIT, NEBULA, SPACE)
R = 150


def earth(n, bsdf, links):
    c = n('ShaderNodeVectorMath', {0: n('ShaderNodeTexCoord').outputs['Object'], 1: (1 / R,) * 3}, operation='MULTIPLY').outputs[0]
    normal = n('ShaderNodeNewGeometry').outputs['Normal']
    sun_ = n('ShaderNodeVectorMath', {0: normal, 1: SUNWARD}, operation='DOT_PRODUCT').outputs['Value']
    night = n.ramp(n.math('MULTIPLY_ADD', sun_, 0.5), (0.38, 1.0), (0.5, 0.0))
    night.node.inputs['Fac'].links[0].from_node.inputs[2].default_value = 0.5
    shape = n.noise(c, 2.6, 12, 0.6)
    land = n.ramp(shape, (0.5, 0.0), (0.525, 1.0))
    soil = n.ramp(n.noise(c, 9, 8), (0.35, (0.02, 0.05, 0.015)), (0.65, (0.16, 0.12, 0.06)))
    mix = n('ShaderNodeMix', data_type='RGBA')
    links.new(land, mix.inputs['Factor'])
    mix.inputs['A'].default_value = (0.004, 0.02, 0.07, 1)
    links.new(soil, mix.inputs['B'])
    swirl = n('ShaderNodeVectorMath', {0: c, 1: n('ShaderNodeTexNoise', {'Vector': c, 'Scale': 3.0}).outputs[1]}, operation='ADD').outputs[0]
    clouds = n.ramp(n.noise(swirl, 5, 12, 0.62), (0.5, 0.0), (0.72, 1.0))
    top = n('ShaderNodeMix', data_type='RGBA')
    links.new(clouds, top.inputs['Factor'])
    links.new(mix.outputs['Result'], top.inputs['A'])
    top.inputs['B'].default_value = (0.75, 0.78, 0.82, 1)
    links.new(top.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.6
    towns = n.math('MULTIPLY', n.ramp(n.noise(c, 160, 3, 0.8), (0.55, 0.0), (0.7, 1.0)), n.ramp(n.noise(c, 13, 6, 0.7), (0.48, 0.0), (0.66, 1.0)))
    towns = n.math('MULTIPLY', n.math('MULTIPLY', towns, land), n.math('MULTIPLY', night, 9.0))
    bsdf.inputs['Emission Color'].default_value = (1, 0.5, 0.16, 1)
    links.new(towns, bsdf.inputs['Emission Strength'])


def air(n, bsdf, links):
    facing = n('ShaderNodeLayerWeight', {'Blend': 0.5}).outputs['Facing']
    normal = n('ShaderNodeNewGeometry').outputs['Normal']
    sun_ = n('ShaderNodeVectorMath', {0: normal, 1: SUNWARD}, operation='DOT_PRODUCT').outputs['Value']
    lit = n('ShaderNodeMapRange', {0: sun_, 1: -0.5, 2: 0.6, 3: 0.12, 4: 1.0}).outputs[0]
    edge = n.ramp(facing, (0.68, 0.0), (0.815, 0.8), (1.0, 0.0))
    bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
    bsdf.inputs['Specular IOR Level'].default_value = 0
    bsdf.inputs['Emission Color'].default_value = (0.08, 0.34, 1, 1)
    links.new(n.math('MULTIPLY', lit, 3.2), bsdf.inputs['Emission Strength'])
    links.new(n.math('MULTIPLY', edge, lit), bsdf.inputs['Alpha'])


def globe_mesh(r):
    def make(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=192, v_segments=96, radius=r)
    return make


planet = show(build('Earth', material('Earth', earth), globe_mesh(R), flat=False), *IN_ORBIT)
AIR = material('Air', air)
AIR.surface_render_method = 'BLENDED'
halo = show(build('Air', AIR, globe_mesh(R * 1.02), flat=False), *IN_ORBIT)
halo.visible_shadow = False
for o in (planet, halo):
    o.location = (200, 0, -R + 4)
disc = show(build('Sun disc', glowing('Sun disc', (1, 0.86, 0.66), 60), lambda bm: ball(bm, (0, 0, 0), 5), flat=False), ORBIT)
disc.location = (330, 118, 74)
disc.visible_shadow = False


def craft(bm):
    box(bm, (0, 0, 0), (1.3, 1.3, 1.6))
    tube(bm, (0, 0, 1.3), 0.7, 0.12, 0.7)


satellite = show(build('Satellite', GOLD, craft), ORBIT)
wings = show(build('Wings', PANEL, lambda bm: [box(bm, (0, s * (1.6 + k * 1.75), 0), (0.06, 1.65, 1.5)) for s in (-1, 1) for k in range(3)]), ORBIT)
wings.parent = satellite
beacon = show(build('Beacon', LAMP, lambda bm: ball(bm, (0, 0, 1.9), 0.11)), ORBIT)
beacon.parent = satellite


def warship(seed):
    """A long hull with a bridge, and its lights. It flies towards -X."""
    r = random.Random(seed)
    hull, lights_ = bmesh.new(), bmesh.new()
    for k in range(9):
        x = (k - 4) * 1.6
        w = 1 - (abs(k - 4.4) / 5.4) ** 2
        box(hull, (x, 0, 0), (1.64, 2.9 * w + 0.5, 1.4 * w + 0.4))
        box(hull, (x, 0, 0.8 * w), (1.2, 1.5 * w, r.uniform(0.3, 1.2)))
    for _ in range(46):
        x = r.uniform(-6, 6.6)
        box(hull, (x, r.uniform(-1.3, 1.3), r.choice((-0.8, 0.8))), (r.uniform(0.2, 1.4), r.uniform(0.2, 0.9), r.uniform(0.2, 0.7)))
    for s_ in (-1, 1):
        box(hull, (1.5, s_ * 2.6, -0.2), (5, 0.7, 0.8))
        box(lights_, (-1.05, s_ * 2.6, -0.2), (0.12, 0.5, 0.45))
        for k in range(6):
            box(lights_, (k * 1.1 - 3, s_ * 1.72, 0.12), (0.5, 0.06, 0.08))
    box(lights_, (-6.9, 0, 0), (0.15, 0.5, 0.25))
    return mesh_object('Warship', hull, HULL, True), mesh_object('Warship lights', lights_, LAMP, True)


warships = [warship(i) for i in range(3)]
fleet = []
random.seed(21)
for i in range(30):
    pair = warships[i % 3]
    start = Vector((rnd(120, 330), rnd(-95, 95), 0))
    start.z = 26 + rnd(-4, 34) + start.x * 0.05
    size = rnd(0.7, 1.7)
    for part in pair:
        fleet.append((copy(part, NEBULA, SPACE, at=start, scale=size), start, rnd(-0.02, 0.02)))
for i, at in enumerate(((60, 13, 21), (74, -16, 26), (95, 24, 30))):  # the first ones, over the camera
    for part in warships[i]:
        fleet.append((copy(part, NEBULA, at=at, scale=1.3), Vector(at), 0))


def flagship():
    hull, lights_ = bmesh.new(), bmesh.new()
    r = random.Random(4)
    for k in range(29):
        y = (k - 14) * 3.5
        w = 1 - abs(y) / 56
        box(hull, (0, y, 0), (26 * w + 5, 3.6, 9 * w + 1.5))
        box(hull, (r.uniform(-3, 3), y, 5 * w + 1), (15 * w + 2, 2.8, 5 * w))
        if k % 2:
            box(lights_, (-13 * w - 2.6, y, r.uniform(-1.4, 1.4)), (0.4, 1.9, 0.3))
    for _ in range(420):
        y = r.uniform(-47, 47)
        w = 1 - abs(y) / 56
        box(hull, (r.uniform(-14, 12) * w, y, r.choice((-1, 1)) * (4.6 * w + 0.6)), (r.uniform(0.6, 4), r.uniform(0.6, 4), r.uniform(0.8, 3.6)))
    for k in range(10):  # claws round the eye
        a = k / 10 * 2 * pi
        box(hull, (-17.5, cos(a) * 7.6, sin(a) * 7.6), (6, 1.5, 3.4), Matrix.Rotation(a + pi / 2, 4, 'X'))
    tube(hull, (-13.5, 0, 0), 9, 8, 5, Matrix.Rotation(pi / 2, 4, 'Y'), 40)
    return mesh_object('Flagship', hull, HULL, True), mesh_object('Flagship lights', lights_, LAMP, True)


def iris(n, bsdf, links):
    """NÉBULA: a violet eye."""
    c = n('ShaderNodeTexCoord').outputs['Object']
    flat = n('ShaderNodeVectorMath', {0: c, 1: (0, 1, 1)}, operation='MULTIPLY').outputs[0]
    d = n.math('DIVIDE', n('ShaderNodeVectorMath', {0: flat}, operation='LENGTH').outputs['Value'], 5.6)
    rays = n.noise(n('ShaderNodeVectorMath', {0: flat}, operation='NORMALIZE').outputs[0], 7, 6, 0.8)
    bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
    links.new(n.ramp(d, (0.0, (1, 0.85, 1)), (0.2, (0.9, 0.35, 1)), (0.6, (0.38, 0.05, 1)), (1.0, (0.1, 0.0, 0.4))), bsdf.inputs['Emission Color'])
    links.new(n.math('MULTIPLY', n.ramp(d, (0.0, 1.0), (0.17, 1.0), (0.24, 0.12), (0.42, 0.55), (1.0, 0.1)), n.math('MULTIPLY', n.math('ADD', rays, 0.1), 8.0)), bsdf.inputs['Emission Strength'])


capital = [*flagship(), build('Eye', material('Eye', iris), lambda bm: ball(bm, (0, 0, 0), 5.6, detail=5), flat=False)]
for o in capital:
    show(o, NEBULA, SPACE)
EYE = Vector((-13.8, 0, 0))
crown = []
for k in range(10):  # the ten cores, round NÉBULA
    crown.append(show(build('Core', CORE, lambda bm: ball(bm, (0, 0, 0), 0.95), flat=False), SPACE))

# ---------------------------------------------------------------- the city
IN_CITY = (CITY, FIRE)
TOWER = material('Tower', windows(0.3, ((1, 0.36, 0.09), (1, 0.7, 0.36)), 1.5, (0.012, 0.012, 0.016)))
random.seed(5)


def towers(bm):
    for side in (-1, 1):
        for row in range(3):
            x = -24.0
            while x < 170:
                w = rnd(9, 16)
                h = rnd(16, 44) + row * 14
                y = side * (9.5 + row * 17 + w / 2)
                box(bm, (x + w / 2, y, h / 2), (w - 1.6, w, h))
                box(bm, (x + w / 2, y, h + 1), (w * 0.5, w * 0.5, rnd(2, 9)))
                x += w + rnd(0, 1.5)


show(build('Towers', TOWER, towers), *IN_CITY)
show(build('Street', material('Street', ground((0.008, 0.008, 0.01), (0.035, 0.033, 0.034), 2.5, 0.6, 0.52)), lambda bm: box(bm, (70, 0, -0.5), (220, 130, 1))), *IN_CITY)
show(build('Lines', glowing('Line', (0.8, 0.7, 0.4), 0.12), lambda bm: [box(bm, (x, 0, 0.0), (2.4, 0.16, 0.02)) for x in range(-18, 150, 6)]), *IN_CITY)


def rubble(bm):
    for _ in range(170):
        y = random.choice((-1, 1)) * rnd(3.2, 9)
        s_ = rnd(0.15, 1.1)
        box(bm, (rnd(-8, 90), y, s_ * 0.2), (s_ * rnd(0.6, 2), s_, s_ * rnd(0.4, 1)), Matrix.Rotation(rnd(0, 3), 4, (rnd(-1, 1), rnd(-1, 1), 1)))


show(build('Rubble', METAL, rubble), *IN_CITY)
drone = build('Drone', METAL, lambda bm: [box(bm, (0, 0, 0), (0.9, 0.7, 0.28)), *[box(bm, (0, s_ * 1.0, 0.12), (0.35, 1.2, 0.06)) for s_ in (-1, 1)]])
drone_eye = build('Drone eye', LAMP, lambda bm: ball(bm, (-0.48, 0, -0.04), 0.13))
swarm = []
for _ in range(16):
    at = Vector((rnd(16, 90), rnd(-7, 7), rnd(5, 17)))
    for part in (drone, drone_eye):
        swarm.append((copy(part, *IN_CITY, at=at, scale=rnd(0.95, 1.05) * 1.2), at, rnd(3, 8)))
for part in warships[1]:
    copy(part, *IN_CITY, at=(118, 5, 60), scale=5.5)

# ---------------------------------------------------------------- the briefing room
IN_ROOM = (BRIEF, FACES)
TABLE = Vector((3.4, 0, 0))
show(build('Room floor', material('Room floor', solid((0.008, 0.009, 0.012), (0.02, 0.022, 0.028), 1.5, 0.16, 0.05)), lambda bm: box(bm, (0, 0, -0.5), (60, 60, 1))), *IN_ROOM)


def table(bm):
    tube(bm, TABLE + Z * 0.32, 1.95, 1.7, 0.64, sides=64)
    tube(bm, TABLE + Z * 0.68, 1.5, 1.45, 0.08, sides=64)


show(build('Table', METAL, table), *IN_ROOM)
for r_, z, m in ((1.72, 0.65, CYAN), (1.3, 0.73, CYAN), (2.0, 0.03, CYAN_SOFT)):
    o = show(ring(r_, 0.016, m), *IN_ROOM)
    o.location = TABLE + Z * z
GLOBE = TABLE + Z * 2.15
GR = 1.18
random.seed(3)


def lattice(bm):
    for k in range(-4, 5):  # parallels
        lat = k * pi / 10
        band(bm, [Vector((cos(a) * cos(lat), sin(a) * cos(lat), sin(lat))) * GR for a in (j / 72 * 2 * pi for j in range(73))], 0.0035)
    for k in range(10):
        lon = k * pi / 10
        band(bm, [Vector((cos(lon) * cos(a), sin(lon) * cos(a), sin(a))) * GR for a in (j / 72 * 2 * pi for j in range(73))], 0.0035)


def band(bm, points, w):
    """A thin square wire through some points."""
    last = None
    for i, p in enumerate(points):
        d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        u = d.cross(Z if abs(d.z) < 0.9 else X).normalized() * w
        v = d.cross(u).normalized() * w
        now = [bm.verts.new(p + q) for q in (u, v, -u, -v)]
        if last:
            for j in range(4):
                bm.faces.new((last[j], now[j], now[(j + 1) % 4], last[(j + 1) % 4]))
        last = now


def continents(bm):
    made = 0
    while made < 5200:
        d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized()
        if noise.fractal(d * 1.5 + Vector((4, 1, 7)), 1, 2, 5) < 0.06:
            continue
        made += 1
        u = d.orthogonal().normalized() * 0.0095
        v = d.cross(u).normalized() * 0.0095
        bm.faces.new([bm.verts.new(d * GR + q) for q in (u, v, -u, -v)])


hologram = [show(build('Lattice', CYAN_SOFT, lattice), *IN_ROOM), show(build('Continents', glowing('Continents', (0.12, 0.6, 1), 3.2), continents), *IN_ROOM)]
marks = []
for k in range(10):  # ten territories
    lat, lon = (((k * 7) % 10) / 10 - 0.42) * 1.9, k * 2 * pi * 0.382
    d = Vector((cos(lon) * cos(lat), sin(lon) * cos(lat), sin(lat)))
    m = show(build('Mark', ORANGE, lambda bm: (ball(bm, (0, 0, 0.06), 0.034), tube(bm, (0, 0, 0.0), 0.005, 0.005, 0.12, sides=6))), *IN_ROOM)
    h = show(ring(0.085, 0.006, ORANGE, 28), *IN_ROOM)
    marks.append((m, h, d))
for _ in range(34):  # screens on the walls
    a, z = rnd(-1.15, 1.15), rnd(0.8, 5)
    red = random.random() < 0.22
    w, h_ = rnd(0.5, 1.5), rnd(0.35, 0.8)
    o = show(build('Screen', glowing('Screen', (0.9, 0.05, 0.03) if red else (0.03, 0.2, 0.8), rnd(0.08, 0.4)), lambda bm: box(bm, (0, 0, 0), (0.03, w, h_ * 0.7))), BRIEF)
    o.location, o.rotation_euler = (cos(a) * 12, sin(a) * 12, z), (0, 0, a)
for y in (-9, -6, 6, 9):
    show(build('Post', METAL, lambda bm: box(bm, (9, y, 3), (0.7, 0.7, 7))), BRIEF)
random.seed(8)
for _ in range(16):
    o = show(build('Far screen', glowing('Far screen', (0.03, 0.2, 0.8) if random.random() < 0.75 else (0.9, 0.12, 0.03), rnd(0.1, 0.45)), lambda bm: box(bm, (-7, rnd(-5, 7), rnd(0.8, 3.6)), (0.03, rnd(0.4, 1.3), rnd(0.3, 0.7)))), FACES)

# ---------------------------------------------------------------- the hangar
GUNS = (GUN1, GUN2, GUN3)
IN_HANGAR = (*GUNS, DOOR)


def hangar(bm):
    box(bm, (0, 0, -0.5), (90, 40, 1))
    for side in (-1, 1):
        box(bm, (0, side * 9, 5), (72, 0.4, 11))
        for x in range(-30, 36, 5):
            box(bm, (x, side * 8.5, 4.5), (0.7, 0.8, 9.4))
            box(bm, (x, side * 4.7, 10), (0.6, 9.6, 0.6), Matrix.Rotation(-side * 0.16, 4, 'X'))
    box(bm, (0, 0, 11.6), (72, 20, 0.3))
    for side in (-1, 1):  # the door, open
        box(bm, (36, side * 7.2, 5), (0.8, 4.6, 11))
    box(bm, (36, 0, 10), (0.8, 20, 4))


show(build('Hangar', METAL, hangar), *IN_HANGAR)
show(build('Hangar lights', glowing('Hangar lights', (0.5, 0.72, 1), 7), lambda bm: [box(bm, (x, s_ * 8.05, 6.6), (2.6, 0.08, 0.12)) for x in range(-28, 34, 5) for s_ in (-1, 1)]), *IN_HANGAR)
random.seed(12)


def crates(bm):
    for _ in range(46):
        x, y, s_ = rnd(-28, 32), random.choice((-1, 1)) * rnd(5.6, 7.6), rnd(0.7, 1.5)
        box(bm, (x, y, s_ / 2), (s_ * rnd(1, 1.6), s_, s_), Matrix.Rotation(rnd(-0.2, 0.2), 4, 'Z'))


show(build('Crates', material('Crate', solid((0.02, 0.022, 0.018), (0.075, 0.075, 0.06), 1.3, 0.6)), crates), *IN_HANGAR)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, 'heavy-rifle.glb'))
rifle = next(o for o in set(bpy.data.objects) - before if o.type == 'MESH' and 'Rifle' in o.name)
for o in set(bpy.data.objects) - before - {rifle}:
    bpy.data.objects.remove(o)
guns = []
for shot, x, color in ((GUN1, -12, (0.06, 0.45, 1)), (GUN2, -2, (1, 0.24, 0.02)), (GUN3, 8, (0.08, 1, 0.28))):
    g = rifle.copy()
    g.data = rifle.data.copy()
    g.rotation_mode = 'XYZ'
    for i, m in enumerate(g.data.materials):
        m = g.data.materials[i] = m.copy()
        b = next(q for q in m.node_tree.nodes if q.type == 'BSDF_PRINCIPLED')
        if m.name.startswith('Team'):
            for l_ in list(b.inputs['Base Color'].links):
                m.node_tree.links.remove(l_)
            b.inputs['Base Color'].default_value = (*color, 1)
            b.inputs['Emission Color'].default_value = (*color, 1)
            b.inputs['Emission Strength'].default_value = 5
        else:
            b.inputs['Metallic'].default_value, b.inputs['Roughness'].default_value = 0.75, 0.33
    show(g, shot)
    guns.append((g, x))
    show(build('Stand', METAL, lambda bm: tube(bm, (x, 0, 0.3), 1.15, 1.0, 0.6, sides=64)), *IN_HANGAR)
    o = show(ring(1.02, 0.025, glowing('Stand ring', color, 12)), *GUNS)
    o.location = (x, 0, 0.62)
bpy.data.objects.remove(rifle)
for part in warships[0]:
    copy(part, DOOR, at=(120, 6, 34), scale=3.2)
show(build('Skyline', HULL, lambda bm: [box(bm, (rnd(90, 150), y, 0), (6, rnd(3, 7), rnd(10, 38))) for y in range(-60, 61, 5)]), DOOR)


# ---------------------------------------------------------------- the ten worlds
def terrain(shot, mat, height, size=(130, 120), res=(190, 170)):
    """Height field ahead of the camera, flat where the two cousins stand."""
    def make(bm):
        bmesh.ops.create_grid(bm, x_segments=res[0], y_segments=res[1], size=1)
        for v in bm.verts:
            x, y = (v.co.x + 1) / 2 * size[0] - 16, v.co.y * size[1] / 2
            near = smooth((Vector((x + 3, y, 0)).length - 3) / 9)
            v.co = (x, y, height(x, y) * near + noise.noise((x * 0.9, y * 0.9, 0)) * 0.05)
    return show(build('Terrain', mat, make, flat=False), shot)


def fractal(x, y, scale, seed=0.0):
    return noise.fractal(Vector((x * scale, y * scale, seed)), 1, 2, 6)


def particles(shot, mat, count, size, spread=((-9, 26), (-13, 13), (-3, 11)), seed=1):
    r = random.Random(seed)

    def make(bm):
        for _ in range(count):
            q = r.uniform(*size)
            ball(bm, [r.uniform(*a) for a in spread], q, detail=1)
    o = show(build('Particles', mat, make), shot)
    o.visible_shadow = False
    return o


CARD = build('Card', SMOKE, lambda bm: bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5))
CARD_FIRE = build('Card fire', FLAME, lambda bm: bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5))
cards = []


def puff(shots, at, size, color, opacity, burning=False, rise=0.0):
    o = copy(CARD_FIRE if burning else CARD, *shots, at=at, scale=size)
    o.color = (*color, opacity)
    o.visible_shadow = False
    cards.append((o, Vector(at), size, rise))


random.seed(31)
# Playa
terrain(BEACH, material('Sand', ground((0.2, 0.13, 0.07), (0.5, 0.36, 0.2), 5, 0.7, 0.45, 0.35)), lambda x, y: 0.35 * fractal(x, y, 0.12) - max(0, x - 7) * 0.09 + max(0, abs(y - 4) - 15) * 0.14)
show(build('Sea', material('Sea', sea), lambda bm: box(bm, (170, 0, -1.35), (330, 500, 1))), BEACH)


def mine(bm):
    ball(bm, (0, 0, 0.3), 0.42)
    for _ in range(16):
        d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized()
        tube(bm, Vector((0, 0, 0.3)) + d * 0.48, 0.05, 0.03, 0.2, Z.rotation_difference(d).to_matrix().to_4x4(), 8)


a_mine, a_light = build('Mine', METAL, mine, flat=False), build('Mine light', LAMP, lambda bm: ball(bm, (0, 0, 0.76), 0.07))
for x, y in ((0.8, 2.3), (2.2, -2.6), (4.6, 0.7), (6.4, -4.4), (7.2, 4.4), (9.6, -1.2), (3, 5.6)):
    for part in (a_mine, a_light):
        copy(part, BEACH, at=(x, y, -0.05 - max(0, x - 7) * 0.09))
for i, (x, y) in enumerate(((70, -26), (88, 6), (104, 34), (125, -52))):
    for part in warships[i % 3]:
        copy(part, BEACH, at=(x, y, 0.4), turn=(0, 0, 1.2), scale=2.1)


def radar(bm):
    box(bm, (46, 24, 2), (6, 6, 6))
    tube(bm, (46, 24, 7), 0.8, 0.5, 6)
    tube(bm, (45, 23.5, 11), 0.5, 4.4, 1.6, Matrix.Rotation(-1.1, 4, 'Y'), 40)


def palms(bm):
    for x, y, lean in ((3, -8.5, 0.12), (7, -10.5, -0.1), (1, 9.5, -0.14), (12, 11, 0.1)):
        top = Vector((x + lean * 8, y - lean * 6, 7.2 + lean * 5))
        band(bm, [Vector((x, y, 0)).lerp(top, k / 9) + Vector((sin(k / 9 * pi) * 0.5, 0, 0)) for k in range(10)], 0.17)
        for j in range(13):
            a = j / 13 * 2 * pi + rnd(-0.2, 0.2)
            out, side = Vector((cos(a), sin(a), 0)), Vector((-sin(a), cos(a), 0))
            for k in range(14):
                p = top + out * k * 0.23 + Z * (0.12 * k - 0.0155 * k * k)
                w = 0.75 * sin(pi * (k + 2) / 17)
                for s_ in (-1, 1):
                    bm.faces.new([bm.verts.new(q) for q in (p, p + out * 0.12, p + out * 0.35 + side * s_ * w - Z * 0.3 * w)])


show(build('Radar', METAL, radar), BEACH)
show(build('Palms', material('Palm', solid((0.012, 0.03, 0.01), (0.05, 0.09, 0.025), 1.5, 0.5)), palms), BEACH)
copy(a_light, BEACH, at=(42.5, 23.5, 11.5), scale=4)

# Ciudad en llamas: fires and smoke, shared with the scene of the attack
for x, y, s_ in ((22, 7.5, 5), (34, -8, 7), (13, -7.2, 3.2), (52, 7, 9), (75, -4, 13), (100, 3, 20)):
    for k in range(3):
        puff(IN_CITY, (x + rnd(-1, 1), y + rnd(-0.6, 0.6), s_ * (0.28 + k * 0.22)), s_ * (0.85 - k * 0.17), (1, 0.24 - k * 0.05, 0.03), 0.9, True, 0.5)
    puff(IN_CITY, (x + 2, y, s_ * 1.5), s_ * 2.3, (0.1, 0.06, 0.05), 0.6, rise=0.8)

# Desierto
DUNE = material('Dune', ground((0.3, 0.155, 0.06), (0.62, 0.36, 0.16), 3, 0.85, 0.0, 0.25))
terrain(DESERT, DUNE, lambda x, y: 5.5 * (1 - abs(noise.noise((x * 0.032 + 3, y * 0.045, 2)))) ** 3 * smooth((x + 6) / 26) - 1.2 + 0.4 * fractal(x, y, 0.05))


def temple(bm):
    for s_ in (-1, 1):
        box(bm, (40, s_ * 6.4, 5), (6, 5.4, 17), Matrix.Rotation(s_ * 0.05, 4, 'X'))
        for k in range(4):
            tube(bm, (31 - k * 5, s_ * (8.5 + k * 0.6), 2.2), 0.85, 0.75, 9 - k * 1.7, sides=14)
    box(bm, (40, 0, 11.4), (6.6, 9.4, 3.4))
    box(bm, (40, 0, 15.2), (7.4, 20, 1.5))


show(build('Temple', STONE, temple), DESERT)
for k in range(10):
    o = show(ring(0.42, 0.075, CORE, 30), DESERT)
    o.location, o.rotation_euler = (36.6, (k - 4.5) * 0.98, 11.5 + 0.5 * cos((k - 4.5) * 0.3)), (0, pi / 2, 0)
for _ in range(16):
    puff((DESERT,), (rnd(62, 90), rnd(-60, 60), rnd(5, 17)), rnd(24, 40), (0.72, 0.4, 0.18), 0.55)

# Nieve
SNOWY = material('Snow', ground((0.42, 0.5, 0.62), (0.82, 0.87, 0.94), 2.2, 0.55, 0.3, 0.35))
terrain(SNOW, SNOWY, lambda x, y: 1.1 * fractal(x, y, 0.07, 5) + 26 * smooth((x - 45) / 60) * (0.5 + abs(fractal(x, y, 0.035, 9))) + max(0, abs(y) - 16) * 0.12)


def station(bm):
    ball(bm, (24, 7, 1.2), 4.2)
    box(bm, (22, -3, 1.6), (9, 5, 3.6))
    box(bm, (27, 14, 1.4), (6, 5, 3))
    for x, y, h_ in ((22, -5, 11), (28, 2, 8)):
        tube(bm, (x, y, h_ / 2), 0.14, 0.06, h_)
        box(bm, (x, y, h_ * 0.75), (0.08, 2.2, 0.08))


show(build('Station', METAL, station, flat=False), SNOW)
show(build('Station snow', SNOWY, lambda bm: (box(bm, (22, -3, 3.55), (9.4, 5.4, 0.4)), box(bm, (27, 14, 3.05), (6.4, 5.4, 0.35)))), SNOW)
show(build('Station lamps', LAMP, lambda bm: (ball(bm, (22, -5, 11.1), 0.22), ball(bm, (28, 2, 8.1), 0.18))), SNOW)
show(build('Station windows', glowing('Warm', (1, 0.6, 0.25), 6), lambda bm: [box(bm, (17.45, -5 + k * 1.3, 1.9), (0.08, 0.7, 0.5)) for k in range(4)]), SNOW)


def crystals(bm):
    for _ in range(13):
        d = Vector((rnd(-0.6, 0.6), rnd(-0.6, 0.6), 1)).normalized()
        q = rnd(0.7, 2.4)
        tube(bm, Vector((5.5, -4.2, -0.2)) + Vector((d.x, d.y, 0)) * 1.1 + d * q / 2, 0.2, 0.02, q, Z.rotation_difference(d).to_matrix().to_4x4(), 6)


show(build('Crystals', glowing('Crystal', (0.45, 0.12, 1), 4), crystals), SNOW)


def curtain(color):
    def make(n, bsdf, links):
        uv = n('ShaderNodeTexCoord').outputs['Generated']
        q = n('ShaderNodeSeparateXYZ', {0: uv})
        fade = n.ramp(q.outputs[2], (0.0, 0.0), (0.12, 0.9), (1.0, 0.0))
        rays = n.ramp(n.noise(n('ShaderNodeVectorMath', {0: uv, 1: (14, 14, 0.6)}, operation='MULTIPLY').outputs[0], 3, 4), (0.35, 0.15), (0.7, 1.0))
        bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
        bsdf.inputs['Specular IOR Level'].default_value = 0
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = 3.2
        links.new(n.math('MULTIPLY', n.math('MULTIPLY', fade, rays), 0.75), bsdf.inputs['Alpha'])
    return make


for i, color in enumerate(((0.05, 1, 0.4), (0.1, 0.8, 0.7), (0.4, 0.2, 1))):
    m = material('Aurora', curtain(color))
    m.surface_render_method = 'BLENDED'

    def drape(bm, i=i):
        last = None
        for k in range(121):
            y = (k - 60) * 2.4
            x = 150 + 16 * sin(y * 0.045 + i * 2) + 7 * sin(y * 0.11 + i)
            now = [bm.verts.new((x, y, 34 + i * 9)), bm.verts.new((x + 6, y, 78 + i * 12))]
            if last:
                bm.faces.new((last[0], now[0], now[1], last[1]))
            last = now
    show(build('Aurora', m, drape, flat=False), SNOW).visible_shadow = False

# Volcán
terrain(VOLCANO, material('Lava rock', ground((0.006, 0.005, 0.005), (0.04, 0.03, 0.027), 2.4, 0.75, 0.2, 0.9, lava=0.16)),
        lambda x, y: 0.9 * fractal(x, y, 0.13, 3) + (lambda d: 40 * math.exp(-d / 21) - (11 * smooth((8 - d) / 4) if d < 8 else 0))(math.hypot(x - 78, y - 6)))
show(build('Crater', ORANGE, lambda bm: tube(bm, (78, 6, 25), 7.5, 7.5, 0.5)), VOLCANO)
for k in range(9):
    puff((VOLCANO,), (78 + rnd(-3, 3), 6 + rnd(-4, 4) - k * 1.8, 30 + k * 6), 14 + k * 5, (1, 0.22, 0.04) if k < 3 else (0.13, 0.07, 0.06), 0.9, k < 3, 1.2)
show(build('Drill', METAL, lambda bm: (tube(bm, (52, -14, 14), 0.5, 4.2, 15, sides=10), box(bm, (52, -14, 23), (9, 9, 4)), *[box(bm, (52 + a * 6, -14 + b * 6, 10), (1, 1, 30), Matrix.Rotation(a * 0.12, 4, 'Y')) for a in (-1, 1) for b in (-1, 1)])), VOLCANO)
show(build('Drill lamps', LAMP, lambda bm: [box(bm, (47.4, -14 + k * 2, 23), (0.1, 1, 0.5)) for k in (-1, 0, 1)]), VOLCANO)

# Fábrica
show(build('Factory floor', material('Factory floor', ground((0.012, 0.014, 0.016), (0.05, 0.055, 0.06), 2, 0.45, 0.3, 0.15)), lambda bm: box(bm, (45, 0, -0.5), (130, 60, 1))), FACTORY)


def plant(bm):
    for y in (-3.6, 3.6):
        box(bm, (45, y, 0.45), (110, 2.3, 0.5))
    for x in range(-6, 90, 8):
        for s_ in (-1, 1):
            box(bm, (x, s_ * 11, 6), (1, 1, 13))
        box(bm, (x, 0, 12), (0.6, 24, 0.9))


show(build('Plant', METAL, plant), FACTORY)
show(build('Plant lights', glowing('Cold', (0.6, 0.85, 1), 8), lambda bm: [box(bm, (x, y, 11.3), (4, 0.25, 0.1)) for x in range(-4, 90, 8) for y in (-3.6, 3.6)]), FACTORY)
show(build('Acid', GREEN, lambda bm: [tube(bm, (x, s_ * 8.6, 1.9), 1.15, 1.15, 3.2) for x in range(4, 80, 9) for s_ in (-1, 1)]), FACTORY)
show(build('Tanks', METAL, lambda bm: [tube(bm, (x, s_ * 8.6, z), 1.4, 1.4, 0.45) for x in range(4, 80, 9) for s_ in (-1, 1) for z in (0.2, 3.6)]), FACTORY)
presses = [show(build('Press', METAL, lambda bm: (box(bm, (0, 0, 0), (2.4, 2.6, 1.4)), box(bm, (0, 0, 3.6), (0.7, 0.7, 6)))), FACTORY) for _ in range(6)]

# Océano
TEAL = material('Sunken', windows(0.12, ((0.05, 0.6, 0.8), (0.1, 1, 0.8)), 1.0, (0.02, 0.035, 0.04)))
terrain(OCEAN, material('Seabed', ground((0.02, 0.04, 0.045), (0.09, 0.13, 0.13), 2.5, 0.9)), lambda x, y: 2.2 * fractal(x, y, 0.06, 7) - 2.5)


def sunken(bm):
    for _ in range(60):
        x, y = rnd(16, 95), random.choice((-1, 1)) * rnd(8, 46)
        w, h_ = rnd(4, 8), rnd(6, 26)
        box(bm, (x, y, h_ / 2 - 3), (w, w, h_), Matrix.Rotation(rnd(-0.16, 0.16), 4, 'X') @ Matrix.Rotation(rnd(-0.12, 0.12), 4, 'Y'))


show(build('Sunken city', TEAL, sunken), OCEAN)
show(build('Reactor', METAL, lambda bm: (tube(bm, (50, 0, 11), 4.2, 1.8, 30, sides=12), tube(bm, (50, 0, 19), 5, 5, 1.6), tube(bm, (50, 0, 10), 5.6, 5.6, 1.2))), OCEAN)
show(build('Reactor light', CYAN, lambda bm: (tube(bm, (50, 0, 20.3), 4.4, 4.4, 0.5), tube(bm, (50, 0, 11), 5.0, 5.0, 0.5), ball(bm, (50, 0, 27), 1.7))), OCEAN)


def cables(bm):
    for k in range(10):
        a = k / 10 * 2 * pi + 0.3
        end = Vector((50 + cos(a) * 34, sin(a) * 34, -1))
        band(bm, [Vector((50, 0, 24)).lerp(end, t) - Z * 11 * sin(pi * t) * 0.8 for t in (j / 24 for j in range(25))], 0.13)


show(build('Cables', CYAN, cables), OCEAN)

# Planeta Alien
terrain(ALIEN, material('Alien soil', ground((0.03, 0.008, 0.05), (0.13, 0.05, 0.16), 2.6, 0.6, 0.35, 0.7)), lambda x, y: 1.5 * fractal(x, y, 0.09, 11) + 16 * smooth((x - 60) / 40) * abs(fractal(x, y, 0.05, 4)))


def horns(bm):
    for x, y, h_ in ((22, -9, 15), (34, 10, 24), (48, -16, 30), (17, 12, 10), (60, 2, 27)):
        last = None
        for k in range(26):
            t = k / 25
            r_ = (1 - t) ** 0.8 * h_ * 0.14 * (1 + 0.16 * sin(k * 1.9)) + 0.03
            mid = Vector((x + sin(t * 2.6) * h_ * 0.12, y + t * t * h_ * 0.22 * (1 if y < 0 else -1), t * h_ - 0.8))
            now = [bm.verts.new(mid + Vector((cos(j / 14 * 2 * pi), sin(j / 14 * 2 * pi), 0)) * r_) for j in range(14)]
            if last:
                for j in range(14):
                    bm.faces.new((last[j], last[(j + 1) % 14], now[(j + 1) % 14], now[j]))
            last = now


SKIN = material('Alien skin', solid((0.02, 0.05, 0.06), (0.16, 0.07, 0.2), 0.8, 0.35, 0.7))
show(build('Horns', SKIN, horns, flat=False), ALIEN)
shrooms = [(rnd(2, 30), random.choice((-1, 1)) * rnd(2.8, 13), rnd(0.5, 2.6)) for _ in range(34)]
show(build('Stalks', SKIN, lambda bm: [(tube(bm, (x, y, s_ * 0.6), s_ * 0.13, s_ * 0.09, s_ * 1.5), ball(bm, (x, y, s_ * 1.35), s_ * 0.62, 0.5)) for x, y, s_ in shrooms], flat=False), ALIEN)
show(build('Spots', glowing('Spots', (0.1, 1, 0.75), 7), lambda bm: [ball(bm, (x + cos(a) * s_ * 0.47, y + sin(a) * s_ * 0.47, s_ * 1.52), s_ * 0.075, detail=2) for x, y, s_ in shrooms for a in (j * 0.9 for j in range(7))]), ALIEN)
show(build('Eyes', glowing('Alien eyes', (1, 0.5, 0.08), 9), lambda bm: [ball(bm, p, r_, detail=2) for p, r_ in (((20.3, -7.9, 5), 0.35), ((20.9, -7.4, 6.8), 0.25), ((31.4, 8.6, 8), 0.5), ((32.4, 7.2, 11), 0.35))]), ALIEN)
for at, r_, color in (((260, -70, 95), 30, (0.5, 0.42, 0.62)), ((280, 62, 70), 13, (0.25, 0.55, 0.55))):
    show(build('Moon', material('Moon', solid(tuple(c * 0.45 for c in color), color, 0.12, 0.9)), lambda bm: ball(bm, at, r_, detail=5), flat=False), ALIEN).visible_shadow = False

ash = glowing('Ash', (1, 0.28, 0.04), 26)
drift = [
    (particles(CITY, ash, 260, (0.008, 0.026)), CITY, (-1.2, 0.8, 1.1)), (particles(FIRE, ash, 260, (0.012, 0.03)), FIRE, (-1.2, 0.8, 1.1)),
    (particles(SNOW, glowing('Flake', (0.75, 0.85, 1), 1.1), 900, (0.012, 0.035)), SNOW, (-3.0, 3.4, -2.0)), (particles(VOLCANO, ash, 420, (0.012, 0.035)), VOLCANO, (-1.0, 1.0, 1.4)),
    (particles(FACTORY, ash, 160, (0.008, 0.02)), FACTORY, (0, 0.4, -2.5)), (particles(OCEAN, glowing('Bubble', (0.35, 0.8, 1), 1.3), 420, (0.015, 0.06)), OCEAN, (0, 0.2, 1.6)),
    (particles(ALIEN, glowing('Spore', (0.25, 1, 0.75), 7), 320, (0.012, 0.04)), ALIEN, (-0.4, 0.5, 0.5)), (particles(DESERT, glowing('Dust', (1, 0.6, 0.3), 0.7), 500, (0.008, 0.02)), DESERT, (-5, 1.5, 0.2)),
]

# ---------------------------------------------------------------- actors
gael, gil = Actor('soldier.glb'), Actor('gilbertito-boy.glb', 0.94)
grunts = [Actor('monster-small.glb', 0.5) for _ in range(3)]
for actor, color in ((gael, (0.05, 0.2, 0.85)), (gil, (0.8, 0.035, 0.03))):
    m = actor.materials['Team']
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    tex = b.inputs['Base Color'].links[0].from_socket
    m.node_tree.links.new(Nodes(m.node_tree)('ShaderNodeVectorMath', {0: tex, 1: color}, operation='MULTIPLY').outputs[0], b.inputs['Base Color'])
for m in {id(m): m for g in grunts for m in g.materials.values()}.values():
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    if 'Glow' in m.name:
        b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (1, 0.13, 0.02, 1), 12
    else:
        b.inputs['Roughness'].default_value = 0.4
HEROES = (BRIEF, FACES, BEACH, DESERT, SNOW, VOLCANO, FACTORY, DOOR)
for a in (gael, gil):
    for o in a.meshes:
        show(o, *HEROES)
for g in grunts:
    for o in g.meshes:
        show(o, CITY)
for y in (-3.6, 3.6):  # the assembly line: the same body, at rest
    for x in range(1, 78, 3):
        for o in grunts[0].meshes:
            c = copy(o, FACTORY, at=(x, y, 0.7), turn=(0, 0, pi), scale=0.42)
            c['line'] = 1
line = [o for o in SHOWN if o.get('line')]


def march(a, t, offset):
    a.reset()
    period = 1.05
    f = (t / period + offset) * 2 * pi
    a.lift = Vector((0, 0.1 * sin(f - 0.35), -0.12 + 0.06 * cos(2 * f - 2.2)))
    a.walk(t, 1.35, period, 0.62, 0.34, begin=-offset * period)
    a.bend('Spine', Z, 0.2 * cos(f))
    a.bend('Spine', Y, 0.08)
    for side, s_ in (('Left', 1), ('Right', -1)):
        a.bend(f'{side}Arm', Y, 0.3 * s_ * cos(f - 0.2))
        a.bend(f'{side}Arm', X, s_ * 0.12)


# ---------------------------------------------------------------- sky, fog, lights, camera
world = scene.world = bpy.data.worlds.new('Sky')
world.use_nodes = True
n = Nodes(world.node_tree)
c = n('ShaderNodeTexCoord').outputs['Generated']
up = n('ShaderNodeSeparateXYZ', {0: c}).outputs[2]
low_, high_ = n('ShaderNodeRGB'), n('ShaderNodeRGB')
stars_, clouds_ = n('ShaderNodeValue'), n('ShaderNodeValue')
mix = n('ShaderNodeMix', data_type='RGBA')
world.node_tree.links.new(n.ramp(up, (0.0, 0.0), (0.14, 0.45), (0.6, 1.0)), mix.inputs['Factor'])
world.node_tree.links.new(low_.outputs[0], mix.inputs['A'])
world.node_tree.links.new(high_.outputs[0], mix.inputs['B'])
flat = n('ShaderNodeMapping', {'Vector': c, 'Scale': (1.6, 1.6, 6.5)}).outputs[0]
cover = n.math('MULTIPLY', n.math('SUBTRACT', n.ramp(n.noise(flat, 2.3, 9, 0.62), (0.34, 0.0), (0.7, 1.0)), 0.55), clouds_.outputs[0])
sky = n('ShaderNodeVectorMath', {0: mix.outputs['Result'], 'Scale': n.math('ADD', cover, 1.0)}, operation='SCALE').outputs[0]
points = n('ShaderNodeTexVoronoi', {'Vector': c, 'Scale': 95.0})
dots = n.math('MULTIPLY', n.ramp(points.outputs[0], (0.0, 1.0), (0.075, 0.0)), n.math('POWER', n('ShaderNodeSeparateXYZ', {0: points.outputs[1]}).outputs[0], 5.0))
star = n('ShaderNodeVectorMath', {0: (0.85, 0.92, 1), 'Scale': n.math('MULTIPLY', dots, stars_.outputs[0])}, operation='SCALE').outputs[0]
world.node_tree.links.new(n('ShaderNodeVectorMath', {0: sky, 1: star}, operation='ADD').outputs[0], world.node_tree.nodes['Background'].inputs[0])

fog_mat = bpy.data.materials.new('Fog')
fog_mat.use_nodes = True
n = Nodes(fog_mat.node_tree)
fog_mat.node_tree.nodes.remove(fog_mat.node_tree.nodes['Principled BSDF'])
tint_, thick_, shine_ = n('ShaderNodeRGB'), n('ShaderNodeValue'), n('ShaderNodeValue')
z = n('ShaderNodeSeparateXYZ', {0: n('ShaderNodeTexCoord').outputs['Object']}).outputs[2]
d = n.math('MULTIPLY', n.ramp(n.math('ADD', z, 0.5), (0.0, 1.0), (0.25, 0.4), (1.0, 0.0)), n.ramp(n.noise(n('ShaderNodeNewGeometry').outputs['Position'], 0.12, 3), (0.3, 0.45), (0.7, 1.4)))
v = n('ShaderNodeVolumePrincipled', {'Color': tint_.outputs[0], 'Density': n.math('MULTIPLY', d, thick_.outputs[0]), 'Anisotropy': 0.35, 'Emission Color': tint_.outputs[0], 'Emission Strength': n.math('MULTIPLY', d, shine_.outputs[0])})
fog_mat.node_tree.links.new(v.outputs[0], next(x for x in fog_mat.node_tree.nodes if x.type == 'OUTPUT_MATERIAL').inputs['Volume'])
o = show(build('Fog', fog_mat, lambda bm: box(bm, (0, 0, 0), (1, 1, 1))), *[s for s in range(len(SECONDS)) if s not in IN_ORBIT])
o.scale, o.location = (150, 130, 34), (58, 0, 15)

cam = link(bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')))
cam.rotation_mode = 'QUATERNION'
cam.data.clip_end = 700
cam.data.dof.use_dof = True
scene.camera = cam
sun = light('Sun', 'SUN', (1, 1, 1))
sun.data.angle = 0.02
key, rim, glow_ = light('Key', 'AREA', (1, 1, 1), 3), light('Rim', 'AREA', (1, 1, 1), 3), light('Glow', 'POINT', (1, 1, 1))
glow_.data.shadow_soft_size = 0.6
for o, *_ in cards:
    o.rotation_mode = 'QUATERNION'
    o.constraints.new('COPY_ROTATION').target = cam

BLACK = (0, 0, 0)
# horizon, zenith, clouds, stars | fog colour, density, glow | sun direction, colour, power
SKIES = {
    ORBIT: (BLACK, BLACK, 0, 5, BLACK, 0, 0, SUNWARD, (1, 0.93, 0.82), 9),
    NEBULA: ((0.012, 0.002, 0.03), (0.003, 0.001, 0.01), 2.0, 5, BLACK, 0, 0, SUNWARD, (1, 0.9, 0.8), 7),
    CITY: ((0.55, 0.13, 0.03), (0.035, 0.015, 0.02), 1.2, 0, (1, 0.36, 0.14), 0.02, 0.012, (1, 0.3, 0.3), (1, 0.4, 0.15), 1.6),
    BRIEF: (BLACK, BLACK, 0, 0, (0.1, 0.4, 1), 0.035, 0.0015, (1, 0, 1), (0.3, 0.5, 1), 0),
    DOOR: ((1.3, 0.42, 0.08), (0.2, 0.06, 0.04), 1.1, 0, (1, 0.5, 0.22), 0.035, 0.004, (1, 0.05, 0.16), (1, 0.55, 0.22), 9),
    BEACH: ((0.8, 0.4, 0.17), (0.03, 0.1, 0.24), 1.3, 0, (1, 0.75, 0.5), 0.006, 0.0015, (0.8, 0.6, 0.35), (1, 0.7, 0.42), 5),
    DESERT: ((0.85, 0.36, 0.11), (0.12, 0.1, 0.13), 0.6, 0, (1, 0.6, 0.3), 0.012, 0.004, (0.6, -0.8, 0.36), (1, 0.66, 0.36), 6.5),
    SNOW: ((0.03, 0.09, 0.16), (0.006, 0.012, 0.045), 0.4, 3, (0.45, 0.68, 1), 0.012, 0.0022, (0.4, 0.7, 0.6), (0.45, 0.68, 1), 1.8),
    VOLCANO: ((0.42, 0.075, 0.015), (0.028, 0.012, 0.012), 1.3, 0, (1, 0.25, 0.06), 0.02, 0.006, (0.9, 0.2, 0.5), (1, 0.32, 0.1), 2.2),
    FACTORY: ((0.012, 0.018, 0.024), (0.006, 0.008, 0.012), 0, 0, (0.45, 0.8, 0.85), 0.025, 0.002, (0.2, 0.3, 1), (0.6, 0.85, 1), 1.2),
    OCEAN: ((0.004, 0.06, 0.12), (0.01, 0.16, 0.26), 0, 0, (0.05, 0.5, 0.8), 0.035, 0.006, (0.25, 0.1, 1), (0.25, 0.75, 1), 3.5),
    ALIEN: ((0.42, 0.1, 0.5), (0.015, 0.1, 0.13), 1.0, 2, (0.75, 0.3, 0.95), 0.014, 0.004, (0.5, 0.75, 0.42), (0.65, 0.95, 0.9), 3.4),
}
SKIES[FACES] = SKIES[BRIEF]
SKIES[FIRE], SKIES[SPACE] = SKIES[CITY], SKIES[NEBULA]
for s in GUNS:
    SKIES[s] = ((0.012, 0.02, 0.05), (0.01, 0.014, 0.03), 0, 0, (0.3, 0.5, 1), 0.02, 0.0008, (0.2, 0, 1), (0.4, 0.6, 1), 0)
# How each world is filmed: camera from, to; look from, to; lens
VIEWS = {
    BEACH: ((-9.5, -0.6, 1.9), (-8.6, -0.5, 2.3), (12, 1, 2.2), (12, 1, 2.4), 26),
    DESERT: ((-9.5, 1.0, 2.0), (-8.7, 0.9, 2.3), (14, 0, 3.3), (14, 0, 3.6), 25),
    SNOW: ((-9.5, -0.8, 1.9), (-8.6, -0.7, 2.2), (14, 1, 3.7), (14, 1, 4.1), 24),
    VOLCANO: ((-9.5, 0.6, 1.9), (-8.7, 0.5, 2.2), (20, 0.5, 4.6), (20, 0.5, 5.2), 24),
    FACTORY: ((-9.5, 0.3, 2.3), (-8.6, 0.2, 2.6), (14, 0, 2.7), (14, 0, 2.7), 25),
    FIRE: ((-6, 1.5, 13), (-1, 1.0, 15), (60, 0, 15), (60, 0, 16), 24),
    OCEAN: ((-8, -2, 7), (-4, -1.5, 8), (42, 0, 9), (42, 0, 9), 25),
    ALIEN: ((-9, -0.6, 1.5), (-6.5, -0.4, 1.9), (18, 0.5, 5), (18, 0.5, 5.4), 25),
    SPACE: ((98, 7, 41), (108, 4, 42), (190, 0, 45), (190, 0, 45), 32),
}


def film(s, t):
    """One frame of a shot: moves everything in it and returns the camera (at, look, lens, focus, f-stop) and the lamps."""
    k = t / SECONDS[s]
    lamps = dict(key=((0, 0, 9), (0, 0, 0), (1, 1, 1), 0), rim=((0, 0, 9), (0, 0, 0), (1, 1, 1), 0), glow=((0, 0, 9), (1, 1, 1), 0))
    if s == ORBIT:
        satellite.location = lerp((24, 7.5, 13.5), (24, 3.2, 14.6), k)
        satellite.rotation_euler = (0.35 + 0.05 * t, 0.25, 0.5 + 0.09 * t)
        planet.rotation_euler = halo.rotation_euler = (0.3, 0.2, 2.1 + t * 0.006)
        lamps['key'] = ((14, -3, 17), (24, 5, 14), (0.75, 0.85, 1), 2600)
        view = (lerp((0, 0, 9), (0, -1.5, 9.8), smooth(k)), lerp((60, 0, 12.5), (60, 0, 12.5), k), 26, 25, 11)
    elif s in (NEBULA, SPACE):
        planet.rotation_euler = halo.rotation_euler = (0.3, 0.2, 2.15 + t * 0.006)
        near = s == SPACE
        base = Vector((190, 0, 45)) if near else lerp((232, 0, 4), (196, 0, 37), smooth(clamp(k * 1.12)))
        for o in capital:
            o.location = base + (EYE if o.name.startswith('Eye') else Vector())
        for i, o in enumerate(crown):
            a = i / 10 * 2 * pi + t * 0.25
            o.location = base + Vector((-19, cos(a) * 15, sin(a) * 15))
        for o, start, sway in fleet:
            o.location = start + Vector((-9.5 * t, sway * 20 * t, -0.4 * t))
        lamps['glow'] = (base + Vector((-26, 0, 0)), (0.5, 0.12, 1), 14000)
        if near:
            a, b, c_, d_, lens = VIEWS[s]
            view = (lerp(a, b, k), lerp(c_, d_, k), lens, 80, 11)
        else:
            view = (lerp((0, -1.5, 9.8), (6, 0, 11), smooth(k)), lerp((60, 0, 13.5), (60, 0, 16.6), smooth(k)), 27, 150, 11)
    elif s in (CITY, FIRE):
        for o, at, speed in swarm:
            o.location = at + Vector((-speed * t, sin(t * 1.3 + at.x) * 0.5, sin(t * 2 + at.y) * 0.25))
        for i, g in enumerate(grunts):
            march(g, t, i * 0.37)
            g.place = (Vector(((14.5, 17.5, 18.8)[i] - 1.35 * t, (0.4, -2.7, 2.9)[i], 0)), pi)
        if s == CITY:
            view = (lerp((0.2, -1.2, 0.75), (1.4, -0.8, 1.15), smooth(k)), lerp((15, 0, 3.4), (15, 0, 2.7), smooth(k)), 26, 12.5 - 1.5 * t, 4)
            lamps['key'] = ((4, -5, 5), (12, 0, 1.2), (0.45, 0.55, 1), 500)
            lamps['rim'] = ((24, 5, 6), (13, 0, 1), (1, 0.35, 0.1), 3000)
        lamps['glow'] = ((34, -5, 4), (1, 0.32, 0.07), 1100)
    elif s in (BRIEF, FACES):
        spin = Quaternion(Z, 0.35 * t + (2 if s == FACES else 0)) @ Quaternion(X, 0.25)
        for o in hologram:
            o.location, o.rotation_mode, o.rotation_quaternion = GLOBE, 'QUATERNION', spin
        for i, (m, h, d_) in enumerate(marks):
            q = spin @ d_
            on = ramp(t, 1.0 + i * 0.17, 1.25 + i * 0.17) if s == BRIEF else 1
            for o in (m, h):
                o.rotation_mode, o.rotation_quaternion = 'QUATERNION', Z.rotation_difference(q)
                o.location = GLOBE + q * GR
            m.scale = (max(on, 0.001) * 1.25,) * 3
            h.scale = (max(on, 0.001) * (1 + 0.45 * (0.5 + 0.5 * sin(t * 5 - i))),) * 3
        for a, begin in ((gael, 0), (gil, 2)):
            soldier_stand(a, t, begin, 0.0)
            a.bend('Head', Y, -0.1)
        lamps['glow'] = (GLOBE, (0.12, 0.5, 1), 90)
        if s == BRIEF:
            gael.place, gil.place = (Vector((0.4, 1.75, 0)), -0.42), (Vector((0.55, -1.7, 0)), 0.42)
            view = (lerp((-4.6, 0.5, 1.5), (-3.3, 0.15, 1.72), smooth(k)), lerp((3.4, 0, 1.75), (3.4, 0, 1.85), k), 27, 5.2, 3.2)
            lamps['rim'] = ((-3, 4.5, 4), (0.5, 0, 1.2), (1, 0.45, 0.2), 380)
            lamps['key'] = ((-3.5, -4, 3.4), (0.5, 0, 1.1), (0.4, 0.6, 1), 330)
        else:
            gael.place, gil.place = (Vector((0.35, 0.5, 0)), -0.45), (Vector((0.5, -0.5, 0)), -0.35)
            view = (lerp((3.35, -1.9, 1.5), (2.9, -1.65, 1.5), smooth(k)), Vector((0.4, 0.02, 1.36)), 44, 3.3 - 0.5 * smooth(k), 2.4)
            lamps['key'] = ((3.0, 0.8, 2.3), (0.4, 0, 1.4), (0.42, 0.68, 1), 330)
            lamps['rim'] = ((-1.8, 2.4, 2.8), (0.4, 0, 1.4), (1, 0.4, 0.14), 420)
    elif s in GUNS:
        g, x = guns[s - GUN1]
        g.location, g.scale = (x, 0, 1.45 + 0.03 * sin(t * 2)), (1.9,) * 3
        g.rotation_euler = (0.06, 0.0, -0.45 + 0.42 * t)
        color = ((0.2, 0.55, 1), (1, 0.4, 0.1), (0.25, 1, 0.45))[s - GUN1]
        view = (lerp((x + 0.7, -3.0, 1.45), (x + 0.2, -2.6, 1.55), smooth(k)), Vector((x - 0.25, 0, 1.36)), 36, 2.95 - 0.4 * smooth(k), 2.8)
        lamps['key'] = ((x - 1.8, -2.2, 3.4), (x, 0, 1.4), (0.8, 0.9, 1), 130)
        lamps['rim'] = ((x + 2.2, 2.2, 2.8), (x, 0, 1.4), color, 260)
        lamps['glow'] = ((x, 0, 0.85), color, 22)
    elif s == DOOR:
        for a, begin, y in ((gael, 0.0, 0.62), (gil, 0.4, -0.58)):
            soldier_walk(a, t, 1.3, begin)
            a.place = (Vector((13 + 1.3 * t - begin * 0.2, y, 0)), 0.0)
            if 0.2 < t < 1.9:  # they look at each other
                a.bend('Head', Z, (-0.55 if a is gael else 0.55) * min(ramp(t, 0.2, 0.55), 1 - ramp(t, 1.4, 1.9)))
        view = (Vector((8.6 + 1.0 * t, -0.25, 1.05 + 0.1 * t)), Vector((30, 0, 2.5)), 30, 4.6 + 0.3 * t, 3.2)
        lamps['key'] = ((8, -4, 5), (15, 0, 1), (0.35, 0.5, 1), 160)
    if s >= BEACH and s != DOOR and s != SPACE:
        a, b, c_, d_, lens = VIEWS[s]
        view = (lerp(a, b, k), lerp(c_, d_, k), lens, 7 if s in HEROES else 30, 5.6)
        if s in HEROES:
            for q, begin, y in ((gael, 0, 0.75), (gil, 2, -0.7)):
                soldier_stand(q, t + begin, begin, 0.25)
                q.place = (Vector((-3, y, 0.02)), 0.0)
            lamps['key'] = ((-9, -5, 5), (-3, 0, 1), {FACTORY: (0.6, 0.9, 1), SNOW: (0.5, 0.7, 1)}.get(s, (1, 0.75, 0.55)), 260)
        if s == VOLCANO:
            lamps['glow'] = ((74, 6, 42), (1, 0.25, 0.04), 90000)
        if s == SNOW:
            lamps['glow'] = ((5.0, -4.2, 1.6), (0.45, 0.12, 1), 260)
        if s == FACTORY:
            lamps['glow'] = ((8, 0, 9), (0.6, 0.85, 1), 1800)
            for o in line:
                o.location.x = o['x0'] - 1.6 * t
            for i, o in enumerate(presses):
                o.location = (9 + (i // 2) * 14, (-3.6, 3.6)[i % 2], 3.8 + 1.5 * abs(sin(t * 3 + i)))
        if s == OCEAN:
            lamps['glow'] = ((44, 0, 27), (0.1, 0.6, 1), 40000)
        if s == ALIEN:
            lamps['glow'] = ((10, 0, 4), (0.2, 1, 0.75), 700)
    for o, shot, speed in drift:
        if shot == s:
            o.location = Vector(speed) * t
    for o, at, size, rise in cards:
        if s in SHOWN[o]:
            o.location = at + Z * rise * t
            o.scale = (size * (1 + 0.05 * t + 0.03 * sin(t * 9 + at.x)),) * 3
    return view, lamps


for o in line:
    o['x0'] = o.location.x
moving = {s: set() for s in range(len(SECONDS))}
for s, objects in ((ORBIT, [satellite, planet, halo]), *[(q, [planet, halo, *capital, *crown, *[f_[0] for f_ in fleet]]) for q in (NEBULA, SPACE)], *[(q, [w_[0] for w_ in swarm]) for q in IN_CITY],
                   *[(q, [*hologram, *[x for m, h, _ in marks for x in (m, h)]]) for q in IN_ROOM], *[(q, [guns[i][0]]) for i, q in enumerate(GUNS)], (FACTORY, [*line, *presses])):
    moving[s] |= set(objects)
for o, shot, _ in drift:
    moving[shot].add(o)
for o, *_ in cards:
    for s in SHOWN[o]:
        moving[s].add(o)


def keep(holder, path, value, frame):
    setattr(holder, path, value)
    holder.keyframe_insert(path, frame=frame)


for s, seconds in enumerate(SECONDS):
    first, count = 1 + s * STRIDE, round(seconds * FPS)
    low, high, cloud, starry, tint, thick, shine, toward, color, energy = SKIES[s]
    for frame in (first - 2, first + count + 2):
        for node, value in ((low_, (*low, 1)), (high_, (*high, 1)), (tint_, (*tint, 1)), (stars_, starry), (clouds_, cloud), (thick_, thick), (shine_, shine)):
            keep(node.outputs[0], 'default_value', value, frame)
        aim(sun, Vector(toward) * 50, (0, 0, 0), frame)
        power(sun, energy, frame)
        keep(sun.data, 'color', color, frame)
    # Things that go in a straight line need few keys; bodies, one per frame.
    for f in range(-1, count + 1):
        t, frame = f / FPS, first + f
        (at, look, lens, focus, stop), lamps = film(s, t)
        if s in HEROES:
            for a in (gael, gil):
                a.key(frame, *a.place)
        if s == CITY:
            for g in grunts:
                g.key(frame, *g.place)
        if f % 4 in (0, 3) or f in (-1, count):
            for o in moving[s]:
                o.keyframe_insert('location', frame=frame)
                o.keyframe_insert('rotation_quaternion' if o.rotation_mode == 'QUATERNION' else 'rotation_euler', frame=frame)
                o.keyframe_insert('scale', frame=frame)
        jolt = shake(t, [(1.0, 0.05), (2.4, 0.07)] if s == CITY else [], 0.0015 if s in (ORBIT, NEBULA, SPACE) else 0.005)
        aim(cam, at + jolt * 0.4, look + jolt, frame)
        keep(cam.data, 'lens', lens, frame)
        keep(cam.data.dof, 'focus_distance', focus, frame)
        keep(cam.data.dof, 'aperture_fstop', stop, frame)
        for o, name in ((key, 'key'), (rim, 'rim')):
            p, to, color_, energy_ = lamps[name]
            aim(o, p, to, frame)
            power(o, energy_, frame)
            keep(o.data, 'color', color_, frame)
        p, color_, energy_ = lamps['glow']
        keep(glow_, 'location', p, frame)
        power(glow_, energy_, frame)
        keep(glow_.data, 'color', color_, frame)

for o, shots in SHOWN.items():  # each set, only in its shots
    last = None
    for s in range(len(SECONDS)):
        hidden = s not in shots
        if hidden != last:
            o.hide_render = hidden
            o.keyframe_insert('hide_render', frame=1 + s * STRIDE - 20)
        last = hidden
scene.eevee.volumetric_end = 160
scene.view_settings.exposure = 0
finish(args, SECONDS, 'n')
