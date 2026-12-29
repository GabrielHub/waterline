"""Blender: geometry arrays + textures from prep.py -> public/assets/fish/<id>.glb
  blender --background --factory-startup --python build_fish.py -- <id> [...]
"""
import os
import sys
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
WORK = ROOT / "assets-src/renders/fish"
DEST = Path(os.environ.get("FISH_DEST") or ROOT / "public/assets/fish")


def image(path, data=False):
    im = bpy.data.images.load(str(path), check_existing=False)
    im.colorspace_settings.name = "Non-Color" if data else "sRGB"
    return im


def material(name, folder, glass=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    def tex(path, data):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = image(path, data)
        n.extension = "REPEAT"
        return n

    if name == "body":
        c = tex(folder / "body_albedo.webp", False)
        nt.links.new(c.outputs["Color"], bsdf.inputs["Base Color"])
        o = tex(folder / "body_orm.webp", True)
        s = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(o.outputs["Color"], s.inputs["Color"])
        nt.links.new(s.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(s.outputs["Blue"], bsdf.inputs["Metallic"])
        # Occlusion goes through the exporter's settings group.
        g = bpy.data.node_groups.get("glTF Material Output")
        if not g:
            g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gn = nt.nodes.new("ShaderNodeGroup")
        gn.node_tree = g
        nt.links.new(s.outputs["Red"], gn.inputs["Occlusion"])
        n = tex(folder / "body_normal.webp", True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
        m.use_backface_culling = True
        if glass:  # clear body: alpha from the base colour, both sides visible
            nt.links.new(c.outputs["Alpha"], bsdf.inputs["Alpha"])
            m.use_backface_culling = False
            m.surface_render_method = "BLENDED"
    else:
        c = tex(folder / "fins.webp", False)
        nt.links.new(c.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(c.outputs["Alpha"], bsdf.inputs["Alpha"])
        bsdf.inputs["Roughness"].default_value = .35
        bsdf.inputs["Metallic"].default_value = 0
        m.use_backface_culling = False
        m.surface_render_method = "BLENDED"
    return m


def mesh(name, geo, mat):
    v, f, uv, col = (geo[f"{name}_{k}"] for k in ("v", "f", "uv", "c"))
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], f.tolist())
    me.polygons.foreach_set("use_smooth", np.ones(len(f), bool))
    lay = me.uv_layers.new(name="UVMap")
    t = uv.reshape(-1, 2).copy()
    t[:, 1] = 1 - t[:, 1]  # image rows run down, Blender v runs up
    lay.data.foreach_set("uv", t.astype(np.float32).ravel())
    ca = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", col.astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    me.materials.append(mat)
    me.validate(verbose=False)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def build(id_):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    folder = WORK / id_
    geo = np.load(folder / "geo.npz")
    for n in ("body", "fins"):
        mesh(n, geo, material(n, folder, n == "body" and "glass" in geo.files))
    DEST.mkdir(parents=True, exist_ok=True)
    out = DEST / f"{id_}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out), export_format="GLB", export_yup=True, export_apply=False,
        export_image_format="AUTO", export_normals=True, export_tangents=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_animations=False, export_skins=False, export_morph=False, export_extras=False,
        export_cameras=False, export_lights=False, export_materials="EXPORT")
    print(f"BUILT {id_} {out.stat().st_size // 1024} KB")


for i in sys.argv[sys.argv.index("--") + 1:]:
    build(i)
