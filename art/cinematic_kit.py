"""What the two parts of the opening cinematic share: node trees, actors and their walk, lights, and how a film is rendered.

Used by cinematic.py (the jungle) and cinematic_story.py (everything before it). Importing it empties Blender's scene.
Models face +X, Z up, metres.
"""
import argparse
import math
import os
import random
import sys
import time

import bpy
from mathutils import Quaternion, Vector, noise

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'src', 'assets')
FPS = 24
STRIDE = 200  # each shot has its own range of frames, so motion blur never crosses a cut
random.seed(7)
rnd = random.uniform
sin, cos, pi = math.sin, math.cos, math.pi
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
AWAY = Vector((0, 0, -60))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS


def arguments(shots):
    a = argparse.ArgumentParser()
    a.add_argument('out')
    a.add_argument('--shots', default=','.join(map(str, range(shots))))
    a.add_argument('--every', type=int, default=1)
    a.add_argument('--first', type=int, default=0)
    a.add_argument('--scale', type=int, default=100)
    a.add_argument('--samples', type=int, default=18)
    a.add_argument('--save')
    a.add_argument('--no-render', action='store_true')
    return a.parse_args(sys.argv[sys.argv.index('--') + 1:])


def clamp(v, a=0.0, b=1.0):
    return max(a, min(b, v))


def smooth(v):
    v = clamp(v)
    return v * v * (3 - 2 * v)


def ramp(t, a, b):
    return smooth((t - a) / (b - a))


def lerp(a, b, k):
    return Vector(a).lerp(Vector(b), k)


def link(o):
    scene.collection.objects.link(o)
    return o


def mesh_object(name, bm, material, flat=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = not flat
    me.materials.append(material)
    return bpy.data.objects.new(name, me)


class Nodes:
    """Short way to write node trees."""

    def __init__(self, tree):
        self.tree = tree

    def __call__(self, kind, inputs=None, **props):
        n = self.tree.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.tree.links.new(v, n.inputs[k])
            else:
                n.inputs[k].default_value = v
        return n

    def noise(self, vector, scale, detail=5, rough=0.55):
        return self('ShaderNodeTexNoise', {'Vector': vector, 'Scale': scale, 'Detail': detail, 'Roughness': rough}).outputs[0]

    def ramp(self, fac, *stops):
        n = self('ShaderNodeValToRGB', {'Fac': fac})
        el = n.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (at, c) in zip(el, stops):
            e.position = at
            e.color = (*c, 1) if isinstance(c, tuple) else (c, c, c, 1)
        return n.outputs[0]

    def math(self, op, a, b=0.0):
        return self('ShaderNodeMath', {0: a, 1: b}, operation=op).outputs[0]


def material(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = Nodes(m.node_tree)
    bsdf = m.node_tree.nodes['Principled BSDF']
    build(n, bsdf, m.node_tree.links)
    return m


def solid(dark, light, scale, rough=0.85, bump=0.4, coords='Object'):
    def build(n, bsdf, links):
        c = n('ShaderNodeTexCoord').outputs[coords]
        a = n.noise(c, scale, 8)
        links.new(n.ramp(a, (0.32, dark), (0.7, light)), bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = rough
        links.new(n('ShaderNodeBump', {'Height': n.noise(c, scale * 3, 8, 0.65), 'Strength': bump, 'Distance': 0.08}).outputs[0], bsdf.inputs['Normal'])
    return build


def glow(color, strength):
    def build(n, bsdf, links):
        bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    return build


def smoke(n, bsdf, links):
    """A soft puff on a card. The object's colour gives tint and opacity; its Random, the shape."""
    info = n('ShaderNodeObjectInfo')
    uv = n('ShaderNodeVectorMath', {0: n('ShaderNodeTexCoord').outputs['Generated'], 1: (1, 1, 0)}, operation='MULTIPLY').outputs[0]  # flat: its Z is not 0
    centred = n('ShaderNodeVectorMath', {0: uv, 1: (0.5, 0.5, 0.0)}, operation='SUBTRACT').outputs[0]
    dist = n('ShaderNodeVectorMath', {0: centred}, operation='LENGTH').outputs['Value']
    fall = n.ramp(dist, (0.05, 1.0), (0.47, 0.0))
    shift = n('ShaderNodeCombineXYZ', {2: n.math('MULTIPLY', info.outputs['Random'], 40.0)}).outputs[0]
    shape = n.ramp(n.noise(n('ShaderNodeVectorMath', {0: uv, 1: shift}, operation='ADD').outputs[0], 3.2, 6, 0.6), (0.34, 0.0), (0.72, 1.0))
    alpha = n.math('MULTIPLY', n.math('MULTIPLY', fall, shape), info.outputs['Alpha'])
    links.new(alpha, bsdf.inputs['Alpha'])
    links.new(info.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 1
    bsdf.inputs['Specular IOR Level'].default_value = 0


def detail(m, scale, strength, rough, tint=None, spots=0.0):
    """Fine relief for the skins: the game's models only carry colour. Generated coordinates follow the body as it bends."""
    n = Nodes(m.node_tree)
    links = m.node_tree.links
    bsdf = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    c = n('ShaderNodeTexCoord').outputs['Generated']
    cells = n('ShaderNodeTexVoronoi', {'Vector': c, 'Scale': scale}, feature='DISTANCE_TO_EDGE').outputs[0]
    h = n.math('ADD', n.ramp(cells, (0.0, 0.0), (0.12, 1.0)), n.noise(c, scale * 0.35, 8, 0.7))
    links.new(n('ShaderNodeBump', {'Height': h, 'Strength': strength, 'Distance': 0.02}).outputs[0], bsdf.inputs['Normal'])
    dirt = n.noise(c, 7, 8, 0.7)
    links.new(n.ramp(dirt, (0.3, rough - 0.14), (0.7, rough + 0.2)), bsdf.inputs['Roughness'])
    source = bsdf.inputs['Base Color'].links[0].from_socket
    hue = n('ShaderNodeHueSaturation', {'Color': source, **(tint or {})}).outputs[0]
    grime = n.ramp(dirt, (0.33, 1 - spots), (0.6, 1.0))
    links.new(n('ShaderNodeVectorMath', {0: hue, 1: grime}, operation='MULTIPLY').outputs[0], bsdf.inputs['Base Color'])


class Actor:
    """A model whose bones are turned about the axes of the model (X forwards, Y left, Z up), each relative to its parent."""

    def __init__(self, file, scale=1.0):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, file))
        new = set(bpy.data.objects) - before
        self.rig = next(o for o in new if o.type == 'ARMATURE')
        self.meshes = [o for o in new if o.type == 'MESH' and o.parent == self.rig]
        for b in self.rig.pose.bones:
            b.custom_shape = None
            b.rotation_mode = 'QUATERNION'
        for o in new:
            if o is not self.rig and o not in self.meshes:
                bpy.data.objects.remove(o)
        self.rig.rotation_mode = 'QUATERNION'
        self.scale = scale
        self.rig.scale = (scale,) * 3
        self.rest = {b.name: b.matrix_local.to_quaternion() for b in self.rig.data.bones}
        self.head = {b.name: b.head_local.copy() for b in self.rig.data.bones}
        self.materials = {s.material.name.split('.')[0]: s.material for m in self.meshes for s in m.material_slots}
        self.reset()

    def reset(self):
        self.turn = {k: Quaternion() for k in self.rest}
        self.lift = Vector()

    def bend(self, bone, axis, angle):
        self.turn[bone] = Quaternion(axis, angle) @ self.turn[bone]

    def leg(self, side, ankle, pitch=0.0):
        """Puts an ankle at a point of the model, bending the knee the way it bends at rest."""
        names = [f'{side}UpLeg', f'{side}Leg', f'{side}Foot']
        h0, k0, a0 = (self.head[x] for x in names)
        hips = self.turn['Hips']
        p = self.head['Hips'] + self.lift + hips @ (h0 - self.head['Hips'])
        upper, lower = k0 - h0, a0 - k0
        a, b = upper.length, lower.length
        line = ankle - p
        d = clamp(line.length, abs(a - b) + 0.01, (a + b) * 0.998)
        line.normalize()
        rest_line = (a0 - h0).normalized()
        out = upper - rest_line * upper.dot(rest_line)
        if out.length < 0.06 * a:
            out = X.copy()
        out = (out - line * out.dot(line)).normalized()
        along = (a * a - b * b + d * d) / (2 * d)
        knee = line * along + out * math.sqrt(max(0, a * a - along * along))
        q1 = upper.rotation_difference(knee)
        q2 = lower.rotation_difference(line * d - knee)
        self.turn[names[0]] = hips.inverted() @ q1
        self.turn[names[1]] = q1.inverted() @ q2
        self.turn[names[2]] = q2.inverted() @ Quaternion(Y, pitch)

    def walk(self, t, speed, period, duty, height, ankle_x=None, begin=0.0, power=1.0):
        """Feet planted while they bear weight. Returns the phase of the left foot. `speed` in metres of the world."""
        reach = speed / self.scale * period * duty * power
        for side, offset in (('Left', 0.0), ('Right', 0.5)):
            f = ((t - begin) / period + offset) % 1
            a = self.head[f'{side}Foot'].copy()
            if ankle_x is not None:
                a.x = ankle_x
            if f < duty:
                a.x += reach * (0.5 - f / duty)
                pitch = 0.45 * power * smooth((f / duty - 0.72) / 0.28)
                a.z += 0.16 * height * smooth((f / duty - 0.72) / 0.28)
            else:
                s = (f - duty) / (1 - duty)
                a.x += reach * (smooth(s) - 0.5)
                a.z += height * (sin(pi * s) + 0.16 * (1 - s) ** 2)
                pitch = 0.45 * power * (1 - s) ** 2 - 0.25 * power * sin(pi * s) * s
            self.leg(side, a, pitch)
        return ((t - begin) / period) % 1

    def key(self, frame, at, heading):
        rig = self.rig
        rig.location = at
        rig.rotation_quaternion = Quaternion(Z, heading)
        rig.keyframe_insert('location', frame=frame)
        rig.keyframe_insert('rotation_quaternion', frame=frame)
        for b in rig.pose.bones:
            r = self.rest[b.name]
            q = r.inverted() @ self.turn[b.name] @ r
            if b.rotation_quaternion.dot(q) < 0:
                q.negate()
            b.rotation_quaternion = q
            b.keyframe_insert('rotation_quaternion', frame=frame)
        hips = rig.pose.bones['Hips']
        hips.location = self.rest['Hips'].inverted() @ self.lift
        hips.keyframe_insert('location', frame=frame)


def soldier_walk(a, t, speed, begin):
    a.reset()
    period = 0.98
    f = (t - begin) / period * 2 * pi
    a.lift = Vector((0, 0.018 * sin(f - 0.3), -0.032 + 0.014 * cos(2 * f - 2.2)))
    a.bend('Hips', Z, -0.09 * cos(f))
    a.walk(t, speed, period, 0.6, 0.12, begin=begin)
    a.bend('Spine', Z, 0.15 * cos(f))
    a.bend('Spine', Y, 0.05)
    a.bend('Head', Z, -0.06 * cos(f))
    a.bend('Head', Y, -0.02)
    for side, s in (('Left', 1), ('Right', -1)):
        a.bend(f'{side}Arm', Y, 0.38 * s * cos(f))
        a.bend(f'{side}ForeArm', Y, -0.22 + 0.16 * s * cos(f))


def soldier_stand(a, t, begin, brace):
    a.reset()
    a.lift = Vector((0, 0, -0.02 - 0.09 * brace + 0.004 * sin(t * 2 + begin)))
    for side, s in (('Left', 1), ('Right', -1)):
        p = a.head[f'{side}Foot'].copy()
        p.y += s * (0.05 + 0.06 * brace)
        p.x += (0.12 if side == 'Left' else -0.16) * (0.4 + brace)
        a.leg(side, p)
        a.bend(f'{side}Arm', X, s * (0.1 + 0.18 * brace))
        a.bend(f'{side}Arm', Y, 0.1)
        a.bend(f'{side}ForeArm', Y, -0.25 - 0.4 * brace)
    a.bend('Spine', Y, 0.06 + 0.12 * brace + 0.012 * sin(t * 2 + begin))
    a.bend('Head', Y, -0.1 - 0.1 * brace)
    a.bend('Head', Z, 0.06 * sin(t * 0.9 + begin))


def light(name, kind, color, size=1.0):
    o = link(bpy.data.objects.new(name, bpy.data.lights.new(name, kind)))
    o.rotation_mode = 'QUATERNION'
    o.data.color = color
    if kind == 'AREA':
        o.data.size = size
    return o


def aim(o, at, to, frame):
    o.location = at
    o.rotation_quaternion = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y')
    o.keyframe_insert('location', frame=frame)
    o.keyframe_insert('rotation_quaternion', frame=frame)


def power(o, energy, frame):
    o.data.energy = energy
    o.data.keyframe_insert('energy', frame=frame)


def shake(t, hits, base=0.006):
    """Hand-held, plus a jolt at each hit."""
    force = base + sum(w * math.exp(-(t - at) * 5.5) for at, w in hits if t >= at)
    return Vector((noise.noise((t * 7, 0, 3)), noise.noise((t * 7, 5, 0)), noise.noise((9, t * 7, 0)))) * force * 2



def finish(args, seconds, prefix):
    """Sets the quality, saves the .blend if asked to, and renders the shots."""
    r = scene.render
    r.engine = 'BLENDER_EEVEE_NEXT'
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 804, args.scale
    r.use_motion_blur = True
    r.motion_blur_shutter = 0.32
    r.image_settings.file_format = 'PNG'
    r.image_settings.compression = 25
    e = scene.eevee
    e.taa_render_samples = args.samples
    e.use_raytracing = True
    e.use_shadows = True
    e.volumetric_tile_size = '8'
    e.volumetric_samples = 48
    e.volumetric_end = 160
    e.use_volumetric_shadows = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.55

    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    layers = tree.nodes.new('CompositorNodeRLayers')
    bloom = tree.nodes.new('CompositorNodeGlare')
    bloom.glare_type = 'BLOOM'
    bloom.quality = 'MEDIUM'
    for name, value in (('Threshold', 1.4), ('Strength', 0.45), ('Size', 0.6)):
        if name in bloom.inputs:
            bloom.inputs[name].default_value = value
    lens_ = tree.nodes.new('CompositorNodeLensdist')
    lens_.inputs['Dispersion'].default_value = 0.008
    out = tree.nodes.new('CompositorNodeComposite')
    tree.links.new(layers.outputs[0], bloom.inputs[0])
    tree.links.new(bloom.outputs[0], lens_.inputs[0])
    tree.links.new(lens_.outputs[0], out.inputs[0])

    scene.frame_start, scene.frame_end = 1, 1 + (len(seconds) - 1) * STRIDE + round(seconds[-1] * FPS)
    for s in range(len(seconds)):
        scene.timeline_markers.new(f'Toma {s + 1}', frame=1 + s * STRIDE)
    print('@@ scene ready')
    if args.save:
        scene.frame_set(1)
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.save), compress=True)
    if not args.no_render:
        for s in map(int, args.shots.split(',')):
            for f in range(args.first, round(seconds[s] * FPS), args.every):
                path = os.path.join(os.path.abspath(args.out), f'{prefix}{s}_{f:03d}.png')
                if os.path.exists(path):  # an interrupted render goes on where it was
                    continue
                begin = time.time()
                scene.frame_set(1 + s * STRIDE + f)
                r.filepath = path
                bpy.ops.render.render(write_still=True)
                print(f'@@ {prefix}{s} f{f} {time.time() - begin:.1f}s', flush=True)
