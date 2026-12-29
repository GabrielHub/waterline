"""Underwater-style lookdev: sand bed, tank lamp from above, dim blue-green surround."""
import math, os
import bpy
import numpy as np
from mathutils import Vector
from mats import TEX, srgb


def setup(lo, hi, samples=128, res=(1000, 800)):
    s = bpy.context.scene
    s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.denoiser = "OPTIX"; s.cycles.max_bounces = 6; s.cycles.use_adaptive_sampling = True
    s.render.resolution_x, s.render.resolution_y = res; s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "JPEG"; s.render.image_settings.quality = 92
    s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.view_settings.exposure = 0.0
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True
    bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (0.16, 0.27, 0.30, 1); bg.inputs[1].default_value = 0.55
    size = np.array(hi) - np.array(lo); d = float(np.linalg.norm(size))
    me = bpy.data.meshes.new("sand"); k = 1.6
    n = 80; g = np.linspace(-k, k, n)
    X, Y = np.meshgrid(g, g, indexing="ij")
    rng = np.random.default_rng(4)
    Z = 0.0012 * np.sin(X * 31 + 2 * np.sin(Y * 13)) * np.sin(Y * 27)
    me.from_pydata(np.stack([X, Y, Z], -1).reshape(-1, 3).tolist(), [], [[i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1] for i in range(n - 1) for j in range(n - 1)])
    o = bpy.data.objects.new("sand", me); s.collection.objects.link(o)
    m = bpy.data.materials.new("sand"); m.use_nodes = True; t = m.node_tree; p = t.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.9
    f = f"{TEX}/natural-sand_a.png"
    if os.path.exists(f):
        c = t.nodes.new("ShaderNodeTexCoord"); mp = t.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (12, 12, 12)
        i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(f); t.links.new(c.outputs["Object"], mp.inputs[0]); t.links.new(mp.outputs[0], i.inputs[0]); t.links.new(i.outputs[0], p.inputs[0])
    o.data.materials.append(m)

    def area(name, loc, look, sx, sy, power, col):
        l = bpy.data.lights.new(name, "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y, l.energy, l.color = sx, sy, power, col
        a = bpy.data.objects.new(name, l); a.location = loc; a.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); s.collection.objects.link(a)
    h = max(0.42, float(hi[2]) + 0.16)
    area("lamp", (0.05, -0.05, h), (0, 0.02, 0), 0.55, 0.12, 4.6 * (h / 0.42) ** 1.4, (1.0, 0.97, 0.9))
    area("window", (-0.8, -0.9, 0.5), (0, 0, 0.1), 0.6, 0.6, 5.0, (0.8, 0.93, 1.0))
    c = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", c); s.collection.objects.link(co); s.camera = co
    c.lens = 60; c.clip_start = 0.005
    return co


def shoot(cam, lo, hi, az, el, path, zoom=1.0, target=None):
    lo, hi = np.array(lo, float), np.array(hi, float); lo[2] = max(lo[2], 0)
    s = bpy.context.scene
    c = (lo + hi) / 2 if target is None else np.array(target, float)
    a, e = math.radians(az), math.radians(el)
    v = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    # Fit the bounding box.
    fov = 2 * math.atan(18 / cam.data.lens); asp = s.render.resolution_y / s.render.resolution_x
    r = np.array([math.cos(a), math.sin(a), 0]); u = np.cross(v, r) * 1.0
    cor = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]) - (lo + hi) / 2
    dist = max(max(abs(q @ r) / math.tan(fov / 2) + q @ v, abs(q @ u) / (math.tan(fov / 2) * asp) + q @ v) for q in cor) * 0.99 / zoom
    p = c + v * dist
    cam.location = p; cam.rotation_euler = (Vector(c.tolist()) - Vector(p.tolist())).to_track_quat("-Z", "Y").to_euler()
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


def clay():
    """Fast untextured look with cavity shading, for judging form."""
    s = bpy.context.scene; s.render.engine = "BLENDER_WORKBENCH"; d = s.display.shading; d.light = "STUDIO"; d.color_type = "SINGLE"; d.single_color = (0.62, 0.60, 0.56); d.show_cavity = True; d.cavity_type = "BOTH"
    d.show_shadows = True; s.display.light_direction = (0.3, 0.35, 0.88); s.view_settings.view_transform = "Standard"; s.view_settings.look = "None"; bpy.data.objects["sand"].hide_render = True
