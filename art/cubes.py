"""Renders what surrounds the visitor, from where the visitor's eyes are: moonlight, colour, direction and distance.
blender -b <original scene.blend> --python art/cubes.py -- <size> <samples> <cpu|gpu> <out folder> [night|moon] [face,face]
The scene is only read. She, the lamp, the pool, the floor and everything within reach are left out: the page has its own.
moon: the roof stands open. Its leaves and the sky above it are left out, the moon shines in from where light.ts has it."""
import math
import os
import sys
import bpy
from mathutils import Vector, Matrix

size, samples, device, out, *more = sys.argv[sys.argv.index('--') + 1:]; state = more[0] if more else 'night'; only = more[1].split(',') if len(more) > 1 else None; size, samples = int(size), int(samples); out = os.path.abspath(out); os.makedirs(out, exist_ok=True)
sc = bpy.context.scene; EYE = Vector((0, -2.25, 1.62))
GONE = ('water', 'rim', 'lily pad', 'water lily', 'stamen', 'stump', 'moss', 'mushroom', 'air', 'flagstones', 'falling leaves', 'wheel')
hidden = 0
for o in bpy.data.objects:
    names = {c.name for c in o.users_collection}; n = o.name.split('.')[0]
    near = False
    if o.type == 'MESH' and 'plants' in names and n not in ('vine', 'ivy'):
        B = [o.matrix_world @ Vector(c) for c in o.bound_box]; near = min(math.hypot(b.x, b.y + 2.25) for b in B) < 1.95 or (n != 'palm trunk' and math.hypot(o.location.x, o.location.y) < 3.0 and o.location.length > .01)
    if names & {'moth', 'lamp', 'table'} or any(n.startswith(g) for g in GONE) or near: o.hide_render = True; hidden += 1
for n in ('moon edge', 'moon edge left', 'open sky', 'return', 'lamp light', 'moon beam', 'moon on her'):
    if n in bpy.data.objects: bpy.data.objects[n].hide_render = True
if state == 'moon':
    M = Vector((-.15, .5, .85)).normalized()                  # MOONWAY of light.ts in Blender's axes
    for o in bpy.data.objects:
        if o.name.startswith('petal') or (o.parent and o.parent.name.startswith('petal')) or o.name.split('.')[0] == 'tie rod': o.hide_render = True; hidden += 1
    sun = bpy.data.objects['moon']; sun.rotation_euler = M.to_track_quat('Z', 'Y').to_euler(); sun.data.energy = 3.8; sun.data.angle = math.radians(3)
    w = sc.world.node_tree
    for n in w.nodes:
        if n.type == 'VECT_MATH' and n.operation == 'DOT_PRODUCT': n.inputs[1].default_value = M
    w.nodes['Background'].inputs[1].default_value = .26
    f = bpy.data.objects['open sky']; f.hide_render = False; f.location = (0, 0, 6.4); f.rotation_euler = (0, 0, 0); f.data.size = 5.4; f.data.energy = 60; f.visible_camera = False
print('hidden', hidden)
cam = bpy.data.cameras.new('cube'); co = bpy.data.objects.new('cube', cam); sc.collection.objects.link(co); sc.camera = co; co.location = EYE; cam.lens_unit = 'FOV'; cam.angle = math.pi / 2; cam.clip_start = .1; cam.clip_end = 200; cam.dof.use_dof = False
r = sc.render; r.resolution_x = r.resolution_y = size; r.resolution_percentage = 100; r.use_border = False; r.threads_mode = 'FIXED'; r.threads = 4; r.use_persistent_data = True
r.engine = 'CYCLES'; c = sc.cycles; c.samples = samples; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.max_bounces = 6; c.volume_bounces = 0; c.sample_clamp_indirect = 3; c.use_adaptive_sampling = True
if device == 'gpu':
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices(); c.device = 'GPU'
    for d in p.devices: d.use = d.type == 'OPTIX'
else: c.device = 'CPU'
vl = sc.view_layers[0]; vl.use_pass_normal = vl.use_pass_diffuse_color = vl.use_pass_position = True; vl.use_pass_transmission_color = False
im = r.image_settings
if hasattr(im, 'media_type'): im.media_type = 'MULTI_LAYER_IMAGE'
im.file_format = 'OPEN_EXR_MULTILAYER'; im.color_depth = '16'; im.exr_codec = 'ZIP'
# towards her, and so on; names as in the page: +x right, +y up, +z towards the visitor's back
FACES = {'pz_front': ((0, 1, 0), (0, 0, 1)), 'px_right': ((1, 0, 0), (0, 0, 1)), 'nx_left': ((-1, 0, 0), (0, 0, 1)), 'nz_back': ((0, -1, 0), (0, 0, 1)), 'py_up': ((0, 0, 1), (0, -1, 0))}
for name, (f, u) in FACES.items():
    if only and name not in only: continue
    f, u = Vector(f), Vector(u); s = f.cross(u); co.matrix_world = Matrix.Translation(EYE) @ Matrix((s, u, -f)).transposed().to_4x4(); r.filepath = f'{out}/{name}.exr'; bpy.ops.render.render(write_still=True); print('face', name, flush=True)
