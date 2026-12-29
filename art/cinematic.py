"""Films "La última resistencia": the Legion Omega's Coloso de Hierro against Gael, Gilbertito and their T-Rex, with the game's own models.

blender -b --factory-startup --python-exit-code 1 --python art/cinematic.py -- <folder for frames> [--shots 0,3] [--every 24] [--scale 50] [--save file.blend]

Everything but the characters is made here: ruins, jungle, sky, ship, fog, dust, embers and all the movement.
Models face +X, Z up, metres. Each shot has its own range of frames (shot n starts at 1 + 200 n), so motion blur never crosses a cut.
Titles, sound and the final file: art/cinematic_edit.py.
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

SECONDS = [4.0, 2.6, 3.4, 3.6, 2.6, 3.2, 2.2, 1.25]  # the last one is the jungle of the ten worlds, in cinematic_story.py's part
args = arguments(len(SECONDS))


# ---------------------------------------------------------------- materials


def mud(n, bsdf, links):
    c = n('ShaderNodeTexCoord').outputs['Object']
    big = n.noise(c, 0.35, 6)
    fine = n.noise(c, 3.5, 10, 0.68)
    earth = n.ramp(fine, (0.3, (0.018, 0.012, 0.008)), (0.72, (0.10, 0.068, 0.04)))
    moss = n.ramp(fine, (0.3, (0.012, 0.02, 0.006)), (0.75, (0.055, 0.085, 0.022)))
    mix = n('ShaderNodeMix', data_type='RGBA')
    links.new(n.ramp(big, (0.5, 0.0), (0.62, 1.0)), mix.inputs['Factor'])
    links.new(earth, mix.inputs['A'])
    links.new(moss, mix.inputs['B'])
    links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    wet = n.ramp(n.noise(c, 0.55, 4), (0.36, 0.07), (0.47, 0.8))  # puddles
    links.new(wet, bsdf.inputs['Roughness'])
    height = n.math('MULTIPLY', fine, wet)
    links.new(n('ShaderNodeBump', {'Height': height, 'Strength': 0.9, 'Distance': 0.12}).outputs[0], bsdf.inputs['Normal'])


def leaf(n, bsdf, links):
    c = n('ShaderNodeObjectInfo').outputs['Random']
    links.new(n.ramp(c, (0.0, (0.012, 0.03, 0.008)), (1.0, (0.05, 0.085, 0.02))), bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.5


MUD = material('Mud', mud)
STONE = material('Stone', solid((0.035, 0.034, 0.03), (0.17, 0.16, 0.135), 1.6))
BARK = material('Bark', solid((0.012, 0.009, 0.006), (0.075, 0.052, 0.034), 2.2, bump=0.8))
LEAF = material('Leaf', leaf)
HULL = material('Hull', solid((0.006, 0.006, 0.008), (0.03, 0.03, 0.035), 0.3, 0.5))
RED = material('ShipLight', glow((1, 0.06, 0.01), 26))
EMBER = material('Ember', glow((1, 0.28, 0.04), 30))
SMOKE = material('Smoke', smoke)
SMOKE.surface_render_method = 'BLENDED'
SMOKE.use_transparent_shadow = True


# ---------------------------------------------------------------- the place
def clear(x, y):
    """The avenue, and the side from which the last shot is filmed."""
    return abs(y) < 6 or (-3 < x < 20 and -13 < y < 0)


bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=260, y_segments=200, size=1)
for v in bm.verts:
    x, y = v.co.x * 85 + 25, v.co.y * 60
    away = smooth((abs(y) - 5) / 12)
    v.co = (x, y, noise.fractal(Vector((x, y, 0)) * 0.4, 1, 2, 5) * (0.035 + 0.45 * away) + away * 0.5)
link(mesh_object('Ground', bm, MUD))


def rock(size, seed):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
    for v in bm.verts:
        p = v.co + Vector((seed * 9, 0, 0))
        v.co *= 0.75 + 0.45 * noise.fractal(p * 1.1, 1, 2, 5) + 0.12 * abs(noise.noise(p * 2.6))
        v.co.z *= 0.65
    bmesh.ops.scale(bm, vec=(size,) * 3, verts=bm.verts)
    return mesh_object('Rock', bm, STONE)


rocks = [rock(1, i) for i in range(5)]
for i in range(190):
    x, y = rnd(-32, 70), rnd(-24, 24)
    size = rnd(0.08, 0.3) if abs(y) < 6 or clear(x, y) else rnd(0.2, 1.3)
    if abs(y) < 3.2:
        size *= 0.35
    o = link(bpy.data.objects.new('Rock', rocks[i % 5].data))
    o.location = (x, y, size * 0.1)
    o.rotation_euler = (rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(0, 6.3))
    o.scale = (size * rnd(0.8, 1.4), size, size)


def column(height, seed, footing=True):
    bm = bmesh.new()
    z = 0.0
    k = 0
    while z < height:
        h = min(rnd(0.9, 1.3), height - z + 0.2)
        ring = bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.72, radius2=0.7, depth=h - 0.04)['verts']
        turn = Matrix.Translation((rnd(-0.06, 0.06), rnd(-0.06, 0.06), z + h / 2)) @ Matrix.Rotation(rnd(-0.025, 0.025), 4, 'X')
        bmesh.ops.transform(bm, matrix=turn, verts=ring)
        z += h
        k += 1
    if footing:
        base = bmesh.ops.create_cube(bm, size=1)['verts']
        bmesh.ops.transform(bm, matrix=Matrix.Translation((0, 0, 0.15)) @ Matrix.Diagonal((2.1, 2.1, 0.5, 1)), verts=base)
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.45], cuts=4, use_grid_fill=True)
    for v in bm.verts:
        p = v.co * 0.9 + Vector((seed * 13, 0, 0))
        bite = max(0, noise.fractal(p, 1, 2, 4) - 0.25)
        broken = smooth((v.co.z - height + 1.0) / 1.0)
        v.co.x *= 1 - bite * 0.7
        v.co.y *= 1 - bite * 0.7
        v.co.z -= broken * (0.5 + noise.noise(p * 2.1)) * 0.9
        v.co += noise.noise_vector(p * 3) * 0.035
    return mesh_object('Column', bm, STONE, flat=True)


for i, x in enumerate(range(-61, 66, 8)):
    for side in (-1, 1):
        if clear(x, side * 7.4):
            continue
        o = link(column(rnd(2.2, 9.5), i * 2 + side))
        o.location = (x + rnd(-0.7, 0.7), side * 7.4 + rnd(-0.4, 0.4), 0)
        o.rotation_euler = (rnd(-0.07, 0.07), rnd(-0.07, 0.07), rnd(0, 6))
for x, y, a in ((4.5, 5.2, 0.5), (24, -5, -0.7), (-14, 5.5, 2.7)):  # fallen
    o = link(column(5, x, False))
    o.location = (x, y, 0.55)
    o.rotation_euler = (0, pi / 2, a)


def trunk(seed):
    bm = bmesh.new()
    rings = []
    lean = Vector((rnd(-0.08, 0.08), rnd(-0.08, 0.08), 0))
    for k in range(34):
        z = k * 0.62
        r = 0.42 * (1 - z / 30) + 0.75 * math.exp(-z * 1.3)
        mid = lean * z + Vector((noise.noise((seed, z * 0.16, 0)), noise.noise((0, z * 0.16, seed)), 0)) * 0.5
        ring = []
        for j in range(18):
            a = j / 18 * 2 * pi
            q = r * (1 + 0.32 * noise.noise((cos(a) * 1.8 + seed, sin(a) * 1.8, z * 0.22)))
            ring.append(bm.verts.new(mid + Vector((cos(a) * q, sin(a) * q, z - 0.3))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for j in range(18):
            bm.faces.new((a[j], a[(j + 1) % 18], b[(j + 1) % 18], b[j]))
    return mesh_object('Trunk', bm, BARK)


def crown(seed):
    bm = bmesh.new()
    for _ in range(1500):
        d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 0.6)))
        p = d.normalized() * rnd(1.6, 4.2)
        p.z *= 0.55
        turn = Matrix.Translation(p) @ Quaternion((rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1))).normalized().to_matrix().to_4x4()
        s = rnd(0.2, 0.5)
        bm.faces.new([bm.verts.new(turn @ Vector(c)) for c in ((-s, 0, 0), (0, -s * 0.4, 0), (s, 0, 0), (0, s * 0.4, 0))])
    return mesh_object('Crown', bm, LEAF, flat=True)


def fern(_):
    bm = bmesh.new()
    for i in range(11):
        turn = Matrix.Rotation(i / 11 * 2 * pi + rnd(-0.25, 0.25), 3, 'Z')
        size, arch = rnd(0.7, 1.1), rnd(0.9, 1.4)

        def spine(k):
            return Vector((size * k, 0, size * (arch * k - 1.25 * k * k)))
        for j in range(2, 17):
            k = j / 17
            p, d = spine(k), (spine(k + 0.03) - spine(k)).normalized()
            w = 0.3 * size * sin(pi * min(1, k + 0.12)) + 0.02
            for side in (-1, 1):
                tip = p + Vector((w * 0.45, side * w, -w * 0.25))
                bm.faces.new([bm.verts.new(turn @ q) for q in (p, p + d * 0.05 * size, tip)])
    return mesh_object('Fern', bm, LEAF, flat=True)


trunks, crowns, ferns = ([make(i * 3.7) for i in range(4)] for make in (trunk, crown, fern))
for i in range(150):
    side = random.choice((-1, 1))
    x, y = rnd(-75, 92), 0
    y = side * (9.8 + max(0, x - 22) * 0.2 + abs(random.gauss(0, 11)))
    if clear(x, y):
        continue
    s = rnd(0.7, 1.25)
    t = link(bpy.data.objects.new('Tree', trunks[i % 4].data))
    t.location, t.scale, t.rotation_euler = (x, y, 0), (s, s, s), (0, 0, rnd(0, 6))
    for _ in range(3):
        c = link(bpy.data.objects.new('Crown', crowns[random.randrange(4)].data))
        c.location = (x + rnd(-2.2, 2.2), y + rnd(-2.2, 2.2), rnd(10, 18) * s)
        c.scale = (rnd(0.8, 1.2),) * 3
        c.rotation_euler = (0, 0, rnd(0, 6))
for i in range(620):
    x, y = rnd(-60, 60), random.choice((-1, 1)) * (5.2 + abs(random.gauss(0, 4.5)))
    if clear(x, y) and abs(y) > 6:
        continue
    f = link(bpy.data.objects.new('Fern', ferns[i % 4].data))
    s = rnd(0.5, 1.35) * (0.6 if abs(y) < 6 else 1)
    f.location, f.scale, f.rotation_euler = (x, y, 0.02 + 0.5 * smooth((abs(y) - 5) / 12)), (s, s, s), (rnd(-0.15, 0.15), rnd(-0.15, 0.15), rnd(0, 6))

# The flagship of the Legion Omega, hanging over the horizon.
hull, lamps = bmesh.new(), bmesh.new()


def box(bm, at, size):
    v = bmesh.ops.create_cube(bm, size=1)['verts']
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ Matrix.Diagonal((*size, 1)), verts=v)


for k in range(26):  # a wedge, wide in the middle
    y = (k - 12.5) * 4.4
    w = 1 - abs(y) / 62
    box(hull, (0, y, 0), (30 * w + 5, 4.6, 7 * w + 1.5))
    box(hull, (rnd(-3, 3), y, -4 * w - 1), (18 * w + 2, 3.4, 5 * w))
    if k % 2 == 0:
        box(lamps, (-15 * w - 2.6, y, rnd(-0.6, 0.6)), (0.4, 2.6, 0.35))
for _ in range(420):
    y = rnd(-52, 52)
    w = 1 - abs(y) / 62
    box(hull, (rnd(-15, 13) * w, y, random.choice((-1, 1)) * (3.6 * w + 0.6)), (rnd(0.6, 4), rnd(0.6, 4), rnd(0.8, 3.4)))
for _ in range(90):
    y = rnd(-46, 46)
    w = 1 - abs(y) / 62
    box(lamps, (-15 * w - 2.6, y, rnd(-2.6, 2.6) * w), (0.3, rnd(0.2, 0.7), 0.14))
box(lamps, (-4, 0, -8.2), (7, 7, 1.0))
for name, b, m in (('Ship', hull, HULL), ('ShipLights', lamps, RED)):
    o = link(mesh_object(name, b, m, flat=True))
    o.location, o.rotation_euler = (128, 10, 40), (0.05, 0, 0.16)
    o.visible_shadow = False

# Sky.
world = scene.world = bpy.data.worlds.new('Dusk')
world.use_nodes = True
n = Nodes(world.node_tree)
c = n('ShaderNodeTexCoord').outputs['Generated']
sep = n('ShaderNodeSeparateXYZ', {0: c})
up = n.ramp(sep.outputs[2], (0.0, (1.0, 0.27, 0.06)), (0.10, (0.62, 0.17, 0.07)), (0.28, (0.13, 0.075, 0.1)), (0.7, (0.022, 0.03, 0.065)))
flat = n('ShaderNodeMapping', {'Vector': c, 'Scale': (1.6, 1.6, 6.5)}).outputs[0]
clouds = n.ramp(n.noise(flat, 2.1, 9, 0.62), (0.36, 0.22), (0.68, 1.35))
east = n.ramp(n.math('MULTIPLY_ADD', sep.outputs[0], 0.5), (0.0, 0.35), (1.0, 1.0))
east.node.inputs['Fac'].links[0].from_node.inputs[2].default_value = 0.5
sky = n('ShaderNodeVectorMath', {0: up, 1: clouds}, operation='MULTIPLY').outputs[0]
sky = n('ShaderNodeVectorMath', {0: sky, 1: east}, operation='MULTIPLY').outputs[0]
back = world.node_tree.nodes['Background']
world.node_tree.links.new(sky, back.inputs[0])
back.inputs[1].default_value = 1.0

# Fog: thick at the ground.
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1)


def fog(n, bsdf, links):
    c = n('ShaderNodeTexCoord').outputs['Object']
    z = n('ShaderNodeSeparateXYZ', {0: c}).outputs[2]
    d = n.ramp(n.math('ADD', z, 0.5), (0.0, 1.0), (0.13, 0.42), (0.45, 0.12), (1.0, 0.0))
    world_c = n('ShaderNodeNewGeometry').outputs['Position']
    d = n.math('MULTIPLY', d, n.ramp(n.noise(world_c, 0.13, 3), (0.3, 0.35), (0.7, 1.5)))
    v = n('ShaderNodeVolumePrincipled', {'Color': (0.8, 0.72, 0.68, 1), 'Density': n.math('MULTIPLY', d, 0.075), 'Anisotropy': 0.45, 'Emission Color': (1, 0.32, 0.13, 1), 'Emission Strength': n.math('MULTIPLY', d, 0.006)})
    out = next(x for x in n.tree.nodes if x.type == 'OUTPUT_MATERIAL')
    n.tree.nodes.remove(bsdf)
    links.new(v.outputs[0], out.inputs['Volume'])


o = link(mesh_object('Fog', bm, material('Fog', fog), flat=True))
o.scale, o.location = (175, 125, 30), (30, 0, 14.5)

# Embers: two clouds of sparks that drift at different speeds.
embers = []
for layer in range(2):
    bm = bmesh.new()
    for _ in range(170):
        r = rnd(0.003, 0.011)
        v = bmesh.ops.create_cone(bm, segments=4, radius1=r, radius2=0, depth=r * 2.4)['verts']
        bmesh.ops.transform(bm, matrix=Matrix.Translation((rnd(-22, 22), rnd(-8, 8), rnd(-3, 9))) @ Matrix.Rotation(rnd(0, 3), 4, 'X'), verts=v)
    e = link(mesh_object('Embers', bm, EMBER, flat=True))
    e.visible_shadow = False
    embers.append(e)


# ---------------------------------------------------------------- actors


coloso = Actor('monster.glb')
trex = Actor('trex.glb', 1.75)
gael = Actor('soldier.glb')
gil = Actor('gilbertito-boy.glb', 0.94)
ACTORS = (coloso, trex, gael, gil)
detail(coloso.materials['Hide'], 75, 0.5, 0.42, {'Saturation': 0.88, 'Value': 0.62}, 0.65)
detail(coloso.materials['Metal'], 30, 0.18, 0.36, {'Value': 0.6}, 0.6)
detail(coloso.materials['Cannon'], 30, 0.15, 0.34, {'Value': 0.6}, 0.6)
detail(trex.materials['Hide'], 95, 0.6, 0.5, {'Hue': 0.472, 'Saturation': 0.62, 'Value': 0.42}, 0.55)
detail(trex.materials['Saddle'], 40, 0.2, 0.55, {'Value': 0.5}, 0.4)
for name, bright in (('Glow', 9), ('CannonGlow', 12)):
    b = next(x for x in coloso.materials[name].node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Emission Color'].default_value = (1, 0.13, 0.02, 1)
    b.inputs['Emission Strength'].default_value = bright
for actor, color in ((gael, (0.05, 0.2, 0.85, 1)), (gil, (0.8, 0.035, 0.03, 1))):  # the vests: blue and red
    m = actor.materials['Team']
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    tex = b.inputs['Base Color'].links[0].from_socket
    m.node_tree.links.new(Nodes(m.node_tree)('ShaderNodeVectorMath', {0: tex, 1: color[:3]}, operation='MULTIPLY').outputs[0], b.inputs['Base Color'])


# ---- how each one moves. All of them take the time of the shot and leave the body posed.
def tail(actor, t, amount, rate, count):
    for i in range(count):
        actor.bend(f'Tail{i + 1}', Z, amount * sin(t * rate - i * 0.8))
        actor.bend(f'Tail{i + 1}', Y, 0.05 * sin(t * rate * 0.7 - i))


STOMP = dict(speed=1.55, period=1.44, duty=0.64)


def coloso_walk(t):
    a = coloso
    a.reset()
    f = t / STOMP['period'] * 2 * pi
    a.lift = Vector((0, 0.13 * sin(f - 0.35), -0.13 + 0.07 * cos(2 * f - 2.2)))
    a.bend('Hips', X, 0.05 * sin(f - 0.3))
    a.bend('Hips', Z, -0.12 * cos(f))
    a.walk(t, height=0.36, **STOMP)
    a.bend('Spine', Z, 0.2 * cos(f))
    a.bend('Spine', X, -0.07 * sin(f))
    a.bend('Spine', Y, 0.07 + 0.03 * cos(2 * f))
    a.bend('Head', Z, -0.1 * cos(f))
    a.bend('Head', Y, -0.08 - 0.04 * cos(2 * f))
    a.bend('Jaw', Y, -0.16 + 0.05 * sin(t * 3))
    for side, s in (('Left', 1), ('Right', -1)):
        a.bend(f'{side}Arm', Y, 0.3 * s * cos(f - 0.2))
        a.bend(f'{side}Arm', X, s * 0.12)
        a.bend(f'{side}ForeArm', Y, -0.15 + 0.12 * s * cos(f - 0.6))
    tail(a, t, 0.16, 4.3, 4)


def coloso_roar(t, begin, end=99):
    """Gathers himself, then opens up."""
    a = coloso
    a.reset()
    pull = ramp(t, begin - 0.75, begin - 0.15) * (1 - ramp(t, begin - 0.1, begin + 0.3))
    out = ramp(t, begin - 0.1, begin + 0.35) * (1 - ramp(t, end, end + 0.6))
    shiver = out * (0.02 * sin(t * 61) + 0.015 * sin(t * 47))
    breath = 0.02 * sin(t * 2.6)
    a.lift = Vector((-0.12 * pull + 0.18 * out, 0, -0.1 - 0.24 * pull + 0.03 * out + breath))
    a.bend('Hips', Y, 0.08 * pull - 0.03 * out)
    a.leg('Left', a.head['LeftFoot'])
    a.leg('Right', a.head['RightFoot'])
    a.bend('Spine', Y, 0.3 * pull - 0.24 * out + breath + shiver)
    a.bend('Head', Y, 0.25 * pull - 0.1 * out)
    a.bend('Head', X, 0.13 * out * sin(t * 5) + shiver * 2)
    a.bend('Head', Z, 0.1 * sin(t * 3.1) * out)
    a.bend('Jaw', Y, -0.32 * (1 - out) + 0.3 * out + shiver)
    a.bend('Cannon', Y, -0.1 * out)
    for side, s in (('Left', 1), ('Right', -1)):
        a.bend(f'{side}Arm', X, s * (0.05 - 0.1 * pull + 0.85 * out + shiver))
        a.bend(f'{side}Arm', Y, 0.4 * pull + 0.1 * out)
        a.bend(f'{side}ForeArm', X, s * 0.1 * out)
        a.bend(f'{side}ForeArm', Y, -0.35 * pull - 0.75 * out + 0.04 * s * sin(t * 9))
        a.bend(f'{side}Hand', Y, -0.3 * out)
    tail(a, t, 0.25, 3, 4)


RUN = dict(speed=8.6, period=0.52, duty=0.36)


def trex_run(t, leap=0.0):
    a = trex
    a.reset()
    f = t / RUN['period'] * 2 * pi
    a.lift = Vector((0, 0.03 * sin(f), -0.07 + 0.055 * cos(2 * f - 2.6) + 0.12 * leap))
    a.bend('Hips', Y, 0.05 + 0.05 * sin(2 * f) - 0.3 * leap)
    a.bend('Hips', X, 0.06 * sin(f))
    a.bend('Hips', Z, -0.07 * cos(f))
    a.walk(t, height=0.33, ankle_x=-0.28, power=1 - 0.4 * leap, **RUN)
    a.bend('Neck', Y, -0.1 - 0.06 * sin(2 * f + 0.5) + 0.1 * leap)
    a.bend('Head', Y, 0.02 - 0.04 * sin(2 * f + 1) + 0.12 * leap)
    a.bend('Neck', Z, 0.06 * cos(f))
    tail(a, t, 0.17, 2 * pi / RUN['period'], 3)


# ---------------------------------------------------------------- lights and camera
cam = link(bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')))
cam.rotation_mode = 'QUATERNION'
cam.data.clip_end = 400
cam.data.dof.use_dof = True
scene.camera = cam


sun = light('Sun', 'SUN', (1, 0.5, 0.22))
sun.data.angle = 0.02
rim = light('Rim', 'AREA', (1, 0.42, 0.16), 3)
fill = light('Fill', 'AREA', (0.35, 0.55, 1), 5)
maw = light('Maw', 'POINT', (1, 0.16, 0.03))
maw.data.shadow_soft_size = 0.3


# Cards of dust. Each one is used once per shot.
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
CARD = mesh_object('Dust', bm, SMOKE).data


def puff(shot, born, life, at, drift, size, color, opacity):
    o = link(bpy.data.objects.new('Dust', CARD))
    o.visible_shadow = False
    o.rotation_mode = 'QUATERNION'
    spin = rnd(-0.5, 0.5)
    first, last = 1 + shot * STRIDE, 1 + shot * STRIDE + round(SECONDS[shot] * FPS)
    start = first + born * FPS
    for hidden, frame in ((True, 0), (False, math.floor(max(first - 1, start))), (True, math.ceil(min(last + 1, start + life * FPS)))):
        o.hide_render = o.hide_viewport = hidden
        o.keyframe_insert('hide_render', frame=frame)
    o.hide_viewport = False
    for k in range(9):
        u = k / 8
        frame = start + u * life * FPS
        if frame > last + 8 or frame < first - 8:
            continue
        spread = 1 - (1 - u) ** 2.6
        o.location = Vector(at) + Vector(drift) * spread
        o.scale = (size * (0.35 + 0.9 * spread),) * 3
        o.color = (*color, opacity * min(1, u * 9) * (1 - u) ** 1.3)
        for path in ('location', 'scale', 'color'):
            o.keyframe_insert(path, frame=frame)
    o['spin'] = spin
    con = o.constraints.new('COPY_ROTATION')
    con.target = cam


EARTH = (0.72, 0.5, 0.34)


def stomp(shot, at, foot, size=1.0, count=9):
    for i in range(count):
        a = i / count * 2 * pi + rnd(-0.3, 0.3)
        d = Vector((cos(a), sin(a), 0)) * rnd(0.7, 1.7) * size
        puff(shot, at, rnd(1.0, 1.9), Vector(foot) + d * 0.25 + Z * 0.1, d + Z * rnd(0.1, 0.55) * size, rnd(0.8, 1.7) * size, EARTH, rnd(0.55, 0.95))


# ---------------------------------------------------------------- the shots


def footfalls(actor, gait, start, heading, seconds, begin=0.0):
    """When and where each foot of a walking actor lands."""
    found = []
    for side, offset in (('Left', 0.0), ('Right', 0.5)):
        k = math.floor(-begin / gait['period']) - 1
        while True:
            t = begin + (k + 1 - offset) * gait['period']
            k += 1
            if t > seconds:
                break
            if t < -0.4:
                continue
            f = actor.head[f'{side}Foot'] * actor.scale
            local = Vector((gait['speed'] * t + gait['speed'] * gait['period'] * gait['duty'] / 2 + (0 if actor is trex else f.x + 0.2), f.y, 0))
            found.append((t, Vector(start) + Quaternion(Z, heading) @ local))
    return sorted(found, key=lambda x: x[0])


HITS = {}
START = {0: (31, 0.4, 0), 1: (11.2, 0, 0)}
for s in (0, 1):
    falls = footfalls(coloso, STOMP, START[s], pi, SECONDS[s])
    HITS[s] = [(t, 0.035 if s == 0 else 0.11) for t, _ in falls]
    for t, p in falls:
        stomp(s, t, p, 1.25 if s == 0 else 1.0, 8 if s == 0 else 13)
HITS[2] = [(1.35, 0.16), (1.8, 0.14), (2.3, 0.12)]
HITS[3] = [(0.9, 0.03), (2.3, 0.04)]
TREX_FROM = {4: (-27, 0.2, 0), 5: (-14.5, 3.3, 0), 6: (-11.6, 0, 0)}
for s in (4, 5, 6):
    falls = footfalls(trex, RUN, TREX_FROM[s], 0, SECONDS[s])
    HITS[s] = [(t, 0.035) for t, _ in falls]
    for t, p in falls:
        if s != 6 or t < 1.45:
            stomp(s, t, p, 0.85, 6)
HITS[5] += [(1.2, 0.05)]
HITS[7] = []
for i in range(12):  # breath of the roar
    puff(2, 1.35 + i * 0.09, 1.1, (8.0, 0, 3.05), (rnd(-2.6, -1.4), rnd(-0.8, 0.8), rnd(-0.9, 0.3)), rnd(0.7, 1.5), (0.55, 0.32, 0.22), 0.28)
for s, x0, x1 in ((0, -6, 26), (3, -16, -2), (5, 2, 24), (6, -2, 18)):  # low mist
    for _ in range(12):
        puff(s, -1.5, 9, (rnd(x0, x1), rnd(-5, 7), rnd(0.1, 0.5)), (rnd(-1, 1), rnd(-1.4, 1.4), 0.3), rnd(3, 6), (0.42, 0.3, 0.26), 0.2)


def film(s, t):
    """One frame: poses the cast and returns camera (at, look, lens, focus, f-stop) and lights."""
    end = SECONDS[s]
    k = t / end
    where = {a: (AWAY, 0.0) for a in ACTORS}
    lights = dict(sun=((1, 0.22, 0.17), 5.0), rim=((0, 0, 9), (0, 0, 0), 0), fill=((0, 0, 9), (0, 0, 0), 0), maw=((0, 0, -30), 0))
    if s == 0:  # AÑO 2089: something walks under the ship
        coloso_walk(t)
        where[coloso] = (Vector(START[0]) - X * STOMP['speed'] * t, pi)
        view = (lerp((-13, -2.4, 1.0), (-10, -1.7, 1.5), smooth(k)), lerp((20, 1.5, 6.2), (20, 1.2, 5.6), k), 27, 34, 5.6)
        lights['sun'] = ((1, 0.12, 0.13), 6)
        lights['fill'] = ((-8, -6, 7), (4, 0, 0), 500)
    elif s == 1:  # his feet
        coloso_walk(t)
        x = START[1][0] - STOMP['speed'] * t
        where[coloso] = (Vector((x, 0, 0)), pi)
        view = (lerp((4.0, -2.3, 0.32), (4.3, -2.1, 0.4), k), lerp((9.4, 0, 0.95), (8.4, 0, 1.25), smooth(k)), 27, x - 5.2, 3.2)
        lights['sun'] = ((1, 0.55, 0.22), 6)
        lights['fill'] = ((1, -5, 3.5), (9, 0, 1.4), 420)
        lights['rim'] = ((x + 4, 4.5, 4), (x, 0, 1.6), 900)
    elif s == 2:  # LEGIÓN OMEGA: the roar
        coloso_roar(t, 1.35)
        where[coloso] = (Vector((10, 0, 0)), pi)
        view = (lerp((4.7, -1.9, 1.7), (5.5, -1.5, 2.1), smooth(k)), lerp((9.2, 0, 3.1), (9.2, 0, 3.55), smooth(k * 1.5)), 31, 4.6, 2.8)
        roar = ramp(t, 1.2, 1.6)
        lights['sun'] = ((1, 0.75, 0.3), 5)
        lights['rim'] = ((13.5, 4, 6), (9.6, 0, 3.4), 1300)
        lights['fill'] = ((3, -4.5, 5), (9.3, 0, 3.2), 480)
        lights['maw'] = ((8.15, 0, 3.0), 25 + 170 * roar * (0.85 + 0.15 * sin(t * 40)))
    elif s == 3:  # Gael and Gilbertito
        speed = 1.3
        soldier_walk(gael, t, speed, 0.0)
        soldier_walk(gil, t, speed, 0.41)
        x = -11 + speed * t
        where[gael] = (Vector((x, 0.5, 0)), -0.03)
        where[gil] = (Vector((x - 0.12, -0.55, 0)), 0.04)
        view = (Vector((x + 3.9 - 0.55 * smooth(k), -0.75, 1.12)), Vector((x, 0.02, 1.22)), 40, 3.7 - 0.55 * smooth(k), 2.4)
        lights['sun'] = ((0.55, 0.85, 0.32), 4.2)
        lights['rim'] = ((x - 3, -3.2, 3.4), (x, 0, 1.3), 420)
        lights['fill'] = ((x + 4, -3.5, 2.6), (x, 0, 1.2), 230)
    elif s == 4:  # the T-Rex
        trex_run(t)
        x = TREX_FROM[4][0] + RUN['speed'] * t
        where[trex] = (Vector((x, 0.2, 0)), 0)
        ahead = 5.6 - 2.2 * k
        view = (Vector((x + ahead, -4.1, 0.75)), Vector((x + 0.9, 0, 1.75)), 27, 5.6, 3.2)
        lights['sun'] = ((-0.35, 1, 0.42), 5.5)
        lights['fill'] = ((x + 5, -5, 3.5), (x, 0, 1.8), 520)
        lights['rim'] = ((x - 3, 4, 5), (x, 0, 2), 900)
    elif s == 5:  # all of them, from behind
        coloso_roar(t, 1.2, 2.5)
        where[coloso] = (Vector((11.5, 0.6, 0)), pi)
        trex_run(t)
        where[trex] = (Vector(TREX_FROM[5]) + X * RUN['speed'] * t, -0.0)
        brace = ramp(t, 1.0, 1.5)
        soldier_stand(gael, t, 0, brace)
        soldier_stand(gil, t, 2, brace)
        where[gael] = (Vector((-2.2, 0.55, 0)), 0.02)
        where[gil] = (Vector((-2.0, -1.35, 0)), 0.06)
        view = (lerp((-6.6, -0.9, 1.45), (-5.7, -0.75, 1.6), smooth(k)), lerp((10, 0.55, 2.2), (10, 0.7, 2.4), k), 27, 9, 4)
        lights['sun'] = ((1, 0.2, 0.16), 6)
        lights['fill'] = ((-8, -4, 5), (0, 0, 1), 380)
        lights['maw'] = ((9.6, 0.6, 3.1), 190 * ramp(t, 1.1, 1.5))
    elif s == 7:  # the jungle, empty: first of the ten worlds
        view = (lerp((-24, -1.5, 3.2), (-21, -1.0, 4.6), k), Vector((10, 0.5, 4.6)), 25, 18, 6)
        lights['sun'] = ((0.7, 0.6, 0.35), 7)
        lights['fill'] = ((-24, -5, 9), (-8, 0, 1), 1500)
    else:  # the clash; the cut hides the blow
        leap = ramp(t, 1.3, 1.75)
        trex_run(t, leap)
        x = TREX_FROM[6][0] + RUN['speed'] * t
        where[trex] = (Vector((x, 0, 1.15 * leap)), 0)
        coloso_roar(t, 0.45, 1.0)
        swing = ramp(t, 1.45, 2.05)
        wind = ramp(t, 0.9, 1.45) * (1 - swing)
        coloso.bend('Spine', Z, -0.35 * wind + 0.45 * swing)
        coloso.bend('Spine', Y, 0.2 * swing)
        coloso.bend('RightArm', Y, 0.7 * wind - 1.5 * swing)
        coloso.bend('RightArm', X, -0.7 * wind)
        coloso.bend('RightForeArm', Y, -0.5 * wind)
        where[coloso] = (Vector((11.2 - 0.7 * swing, 0, 0)), pi)
        view = (lerp((5.6, -9.6, 1.0), (6.6, -8.0, 1.25), smooth(k)), lerp((6.6, 0, 2.25), (8.0, 0, 2.5), smooth(k)), 27, 8.8, 4)
        lights['sun'] = ((0.35, 1, 0.24), 6)
        lights['fill'] = ((5, -9, 6), (8, 0, 2), 900)
        lights['maw'] = ((9.3, -0.2, 3.1), 130)
    return where, view, lights


for s, seconds in enumerate(SECONDS):
    first = 1 + s * STRIDE
    for f in range(-1, round(seconds * FPS) + 1):
        t = f / FPS
        frame = first + f
        where, (at, look, lens, focus, stop), lamps_ = film(s, max(t, 0) if s == 5 else t)
        for a in ACTORS:
            place, heading = where[a]
            if place is AWAY:
                a.reset()
            a.key(frame, place, heading)
        jolt = shake(t, HITS[s])
        aim(cam, at + jolt * 0.4, look + jolt, frame)
        cam.data.lens = lens
        cam.data.dof.focus_distance = focus
        cam.data.dof.aperture_fstop = stop
        for path in ('lens', 'dof.focus_distance', 'dof.aperture_fstop'):
            cam.data.keyframe_insert(path, frame=frame)
        direction, energy = lamps_['sun']
        aim(sun, Vector(direction) * 50, (0, 0, 0), frame)
        power(sun, energy, frame)
        for o, key in ((rim, 'rim'), (fill, 'fill')):
            p, to, energy = lamps_[key]
            aim(o, p, to, frame)
            power(o, energy, frame)
        maw.location = lamps_['maw'][0]
        maw.keyframe_insert('location', frame=frame)
        power(maw, lamps_['maw'][1], frame)
        for i, e in enumerate(embers):
            e.location = Vector((at.x + (6 if look.x > at.x else -6), 0, 0)) + Vector((-0.5 - i * 0.5, 0.35 - i * 0.6, 0.55 + i * 0.5)) * t
            e.location.x = round(at.x) + (7 if look.x > at.x else -7) - (0.5 + i * 0.5) * t if s not in (3, 4) else (-8 if s == 3 else -14) - i * t
            e.keyframe_insert('location', frame=frame)

finish(args, SECONDS, 's')
