import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector

"""
Blender 5.3.1 — Large Business (Gold) Moving 3D Environment
Completely distinct architectural space from Max Business:
A sweeping circular brushed-gold colonnade rotunda with tiered ceiling coffers,
recessed warm amber cove lighting, reflective obsidian marble floor, and a
warm golden-hour dusk skyscraper skyline with suspended rotating gold rings.

Usage:
  blender --background --python build_large_gold.py -- --preview
  blender --background --python build_large_gold.py -- --render
"""

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PREVIEW_PATH = os.path.join(OUT_DIR, "large-gold-poster.png")
VIDEO_PATH = os.path.join(OUT_DIR, "large-gold-env.mp4")

MODE = "preview"
if "--" in sys.argv:
    args = sys.argv[sys.argv.index("--") + 1:]
    if "--render" in args:
        MODE = "render"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_socket(node, name, value):
    if name in node.inputs:
        node.inputs[name].default_value = value


def make_gold_mat(name="SatinGold", base=(0.95, 0.73, 0.27, 1.0), rough=0.23):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", base)
    set_socket(bsdf, "Metallic", 1.0)
    set_socket(bsdf, "Roughness", rough)
    set_socket(bsdf, "Coat Weight", 0.35)
    set_socket(bsdf, "Coat Roughness", 0.12)
    return mat


def make_obsidian_floor_mat():
    mat = bpy.data.materials.new("ObsidianMarble")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", (0.032, 0.028, 0.026, 1.0))
    set_socket(bsdf, "Metallic", 0.12)
    set_socket(bsdf, "Roughness", 0.08)
    set_socket(bsdf, "Specular IOR Level", 0.85)
    set_socket(bsdf, "Coat Weight", 0.85)
    set_socket(bsdf, "Coat Roughness", 0.04)

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.2
    noise.inputs["Detail"].default_value = 8.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.56
    ramp.color_ramp.elements[0].color = (0.025, 0.022, 0.020, 1.0)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = (0.18, 0.13, 0.055, 1.0)  # subtle gold marble veining
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_emissive(name, color, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", color)
    set_socket(bsdf, "Emission Color", color)
    set_socket(bsdf, "Emission Strength", strength)
    return mat


def make_dusk_tower_mat(idx):
    mat = bpy.data.materials.new(f"DuskTower_{idx}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    set_socket(bsdf, "Base Color", (0.095, 0.082, 0.074, 1.0))
    set_socket(bsdf, "Metallic", 0.72)
    set_socket(bsdf, "Roughness", 0.16)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Location"].default_value = (idx * 2.1, idx * 1.4, idx * 0.9)

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    add_xy = nt.nodes.new("ShaderNodeMath")
    add_xy.operation = 'ADD'
    comb = nt.nodes.new("ShaderNodeCombineXYZ")

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Scale"].default_value = 0.92
    brick.inputs["Mortar Size"].default_value = 0.12
    brick.inputs["Mortar Smooth"].default_value = 0.015
    brick.inputs["Brick Width"].default_value = 0.68
    brick.inputs["Row Height"].default_value = 0.42
    brick.inputs["Color1"].default_value = (0.0, 0.0, 0.0, 1.0)
    brick.inputs["Color2"].default_value = (1.0, 0.76, 0.34, 1.0)
    brick.inputs["Mortar"].default_value = (0.0, 0.0, 0.0, 1.0)

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 1.05
    vor.inputs["Randomness"].default_value = 0.08
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.16
    ramp.color_ramp.elements[0].color = (0.14, 0.11, 0.09, 1.0)
    ramp.color_ramp.elements[1].position = 0.62
    ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs["Factor"].default_value = 1.0

    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["X"], add_xy.inputs[0])
    nt.links.new(sep.outputs["Y"], add_xy.inputs[1])
    nt.links.new(add_xy.outputs["Value"], comb.inputs["X"])
    nt.links.new(sep.outputs["Z"], comb.inputs["Y"])
    nt.links.new(comb.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(comb.outputs["Vector"], vor.inputs["Vector"])
    nt.links.new(vor.outputs["Color"], ramp.inputs["Fac"])
    nt.links.new(brick.outputs["Color"], mix.inputs["A"])
    nt.links.new(ramp.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Emission Color"])
    set_socket(bsdf, "Emission Strength", 1.95)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def build_rotunda(gold_mat, gold_deep, cove_mat, floor_mat):
    # Reflective obsidian marble floor
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=18.0, depth=0.3, location=(0.0, 4.0, -3.35))
    fl = bpy.context.active_object
    fl.data.materials.append(floor_mat)

    # Outer gold floor inlay ring
    for r, tr in [(6.8, 0.06), (10.8, 0.09)]:
        bpy.ops.mesh.primitive_torus_add(major_segments=96, minor_segments=16, major_radius=r, minor_radius=tr, location=(0.0, 4.0, -3.19))
        inlay = bpy.context.active_object
        inlay.scale = (1.0, 1.0, 0.25)
        inlay.data.materials.append(gold_mat)

    # Tall sweeping colonnade of 12 satin-gold architectural columns (open front/back vistas)
    num_cols = 12
    radius = 10.6
    for i in range(num_cols):
        ang = math.radians(-165 + i * (330 / (num_cols - 1)))
        # Leave central sightline wide open for dusk skyline
        if abs(ang) < math.radians(24):
            continue
        x = math.sin(ang) * radius
        y = 4.0 + math.cos(ang) * radius
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.42, depth=12.6, location=(x, y, 3.1))
        col = bpy.context.active_object
        bpy.ops.object.shade_smooth()
        col.data.materials.append(gold_mat)

        # Base plinth & capital ring
        for z_cap, rad, dp in [(-2.95, 0.62, 0.45), (9.1, 0.66, 0.42)]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=rad, depth=dp, location=(x, y, z_cap))
            cap = bpy.context.active_object
            bpy.ops.object.shade_smooth()
            cap.data.materials.append(gold_deep)

        # Recessed warm vertical accent strip facing center
        ix = x - math.sin(ang) * 0.43
        iy = y - math.cos(ang) * 0.43
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ix, iy, 3.0), rotation=(0.0, 0.0, -ang))
        strip = bpy.context.active_object
        strip.scale = (0.04, 0.04, 11.2)
        strip.data.materials.append(cove_mat)

    # Tiered circular gold ceiling coffers + glowing cove light rings
    for z, r, minor in [(9.3, 11.2, 0.42), (10.1, 8.6, 0.34), (10.9, 6.2, 0.28)]:
        bpy.ops.mesh.primitive_torus_add(major_segments=96, minor_segments=24, major_radius=r, minor_radius=minor, location=(0.0, 4.0, z))
        ring = bpy.context.active_object
        ring.data.materials.append(gold_mat)

        bpy.ops.mesh.primitive_torus_add(major_segments=96, minor_segments=12, major_radius=r - 0.42, minor_radius=0.06, location=(0.0, 4.0, z - 0.26))
        led = bpy.context.active_object
        led.data.materials.append(cove_mat)

    # Subtle satin-gold perimeter parapet ring grounding the terrace over the city
    bpy.ops.mesh.primitive_torus_add(major_segments=96, minor_segments=16, major_radius=17.4, minor_radius=0.14, location=(0.0, 4.0, -2.15))
    rail = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    rail.data.materials.append(gold_deep)

    # Suspended animated concentric brushed-gold chandelier rings with fine inner LED inlay
    rings = []
    specs = [(5.3, 3.9, 0.14, 14), (3.85, 2.95, 0.12, -18), (2.35, 2.05, 0.095, 22)]
    for idx, (z, r, minor, tilt) in enumerate(specs):
        bpy.ops.mesh.primitive_torus_add(major_segments=112, minor_segments=28, major_radius=r, minor_radius=minor, location=(0.0, 4.0, z))
        rg = bpy.context.active_object
        rg.name = f"ChandelierRing_{idx}"
        bpy.ops.object.shade_smooth()
        rg.rotation_euler = (math.radians(tilt), math.radians(tilt * 0.4), 0.0)
        rg.data.materials.append(gold_mat if idx != 1 else gold_deep)

        bpy.ops.mesh.primitive_torus_add(major_segments=112, minor_segments=14, major_radius=r - minor * 0.78, minor_radius=0.028, location=(0.0, 0.0, 0.0))
        inlay = bpy.context.active_object
        inlay.name = f"ChandelierLed_{idx}"
        bpy.ops.object.shade_smooth()
        inlay.rotation_euler = (0.0, 0.0, 0.0)
        inlay.parent = rg
        inlay.data.materials.append(cove_mat)
        rings.append(rg)

    return rings


def build_dusk_skyline():
    towers = [
        (-11.5, 34.0, 7.5, 6.5, 22.0),
        (-4.0, 42.0, 6.2, 6.4, 24.5),
        (4.2, 40.0, 6.6, 6.0, 23.0),
        (12.2, 33.0, 8.0, 6.8, 20.5),
        (0.2, 52.0, 9.2, 7.2, 26.0),
        (-18.5, 40.0, 8.5, 7.0, 19.0),
        (18.5, 41.0, 8.5, 7.0, 20.0),
    ]
    for i, (tx, ty, tw, td, th) in enumerate(towers):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(tx, ty, -10.0 + th * 0.5))
        t_obj = bpy.context.active_object
        t_obj.scale = (tw, td, th)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        t_obj.data.materials.append(make_dusk_tower_mat(i))


def setup_world_and_lights():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("AmberDusk")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.15

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.20, 0.11, 0.04, 1.0)  # deep golden amber dusk horizon
    e_mid = ramp.color_ramp.elements.new(0.24)
    e_mid.color = (0.06, 0.04, 0.035, 1.0)
    ramp.color_ramp.elements[2].position = 0.65
    ramp.color_ramp.elements[2].color = (0.012, 0.011, 0.018, 1.0)

    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    def add_area(name, loc, rot_deg, color, energy, size, visible_glossy=True):
        bpy.ops.object.light_add(type='AREA', location=loc, rotation=[math.radians(a) for a in rot_deg])
        lt = bpy.context.active_object
        lt.name = name
        lt.data.color = color
        lt.data.energy = energy
        lt.data.size = size
        if hasattr(lt, "visible_glossy"):
            lt.visible_glossy = visible_glossy
        if hasattr(lt, "visible_camera"):
            lt.visible_camera = False

    add_area("WarmKeyL", (-8.5, -2.5, 6.0), (54, 0, -42), (1.0, 0.78, 0.38), 1900.0, 8.0, True)
    add_area("WarmKeyR", (8.5, -2.5, 5.5), (56, 0, 42), (1.0, 0.74, 0.32), 1750.0, 8.0, True)
    add_area("TopOculus", (0.0, 4.0, 12.0), (0, 0, 0), (1.0, 0.84, 0.50), 2100.0, 9.0, True)
    add_area("HorizonBounce", (0.0, 18.0, 1.2), (-86, 0, 0), (1.0, 0.70, 0.28), 1200.0, 12.0, False)


def setup_animation(rings, total_frames=96):
    bpy.ops.object.camera_add(location=(0.0, -8.8, 0.6), rotation=(math.radians(90.0), 0.0, 0.0))
    cam = bpy.context.active_object
    cam.data.lens = 24.0
    cam.data.clip_end = 300.0
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 12.5
    cam.data.dof.aperture_fstop = 4.0
    bpy.context.scene.camera = cam

    for f in range(1, total_frames + 1):
        t = (f - 1) / total_frames
        ang = t * math.tau
        cam.location.x = math.sin(ang) * 1.65
        cam.location.y = -8.8 + (1.0 - math.cos(ang)) * 0.65
        cam.location.z = 0.55 + math.sin(ang * 2.0) * 0.22
        direction = Vector((0.0, 10.0, 1.8)) - cam.location
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        cam.keyframe_insert(data_path="location", frame=f)
        cam.keyframe_insert(data_path="rotation_euler", frame=f)

        for idx, rg in enumerate(rings):
            sign = 1 if idx % 2 == 0 else -1
            rg.rotation_euler.z = sign * ang
            rg.keyframe_insert(data_path="rotation_euler", frame=f)


def configure_render(scene, mode):
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 24 if mode == "render" else 32
    if hasattr(scene.eevee, "use_raytracing"):
        scene.eevee.use_raytracing = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.fps = 24
    scene.frame_start = 1
    scene.frame_end = 96

    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    scene.view_settings.exposure = -0.25

    os.makedirs(OUT_DIR, exist_ok=True)
    if mode == "preview":
        scene.render.image_settings.file_format = 'PNG'
        scene.render.filepath = PREVIEW_PATH
        scene.frame_set(1)
    else:
        if hasattr(scene.render.image_settings, "media_type"):
            scene.render.image_settings.media_type = 'VIDEO'
        scene.render.image_settings.file_format = 'FFMPEG'
        scene.render.ffmpeg.format = 'MPEG4'
        scene.render.ffmpeg.codec = 'H264'
        scene.render.ffmpeg.audio_codec = 'NONE'
        scene.render.ffmpeg.constant_rate_factor = 'HIGH'
        scene.render.ffmpeg.ffmpeg_preset = 'GOOD'
        scene.render.filepath = VIDEO_PATH


def main():
    clear_scene()
    scene = bpy.context.scene
    gold_mat = make_gold_mat("GoldRotunda", (0.96, 0.74, 0.26, 1.0), 0.22)
    gold_deep = make_gold_mat("GoldDeep", (0.78, 0.54, 0.18, 1.0), 0.28)
    cove_mat = make_emissive("WarmCove", (1.0, 0.80, 0.42, 1.0), 4.8)
    floor_mat = make_obsidian_floor_mat()

    rings = build_rotunda(gold_mat, gold_deep, cove_mat, floor_mat)
    build_dusk_skyline()
    setup_world_and_lights()
    setup_animation(rings, 96)
    configure_render(scene, MODE)

    if MODE == "preview":
        bpy.ops.render.render(write_still=True)
        print("PREVIEW_DONE:", PREVIEW_PATH)
    else:
        bpy.ops.render.render(animation=True)
        print("VIDEO_DONE:", VIDEO_PATH)


if __name__ == "__main__":
    main()
