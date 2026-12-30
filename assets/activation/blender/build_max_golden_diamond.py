import bpy
import bmesh
import math
import os
import random
import sys
from mathutils import Vector, Euler

"""
Blender 5.3.1 — Max Business (Golden Diamond) Moving 3D Environment
Monumental 45-degree nested brushed-gold diamond-lattice trusses with real
diagonal cross-bracing, glazing, diamond rim facets, elevated skybridges,
and an illuminated dusk/night skyscraper skyline with a diagrid tower.

Usage:
  blender --background --python build_max_golden_diamond.py -- --preview
  blender --background --python build_max_golden_diamond.py -- --render
"""

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PREVIEW_PATH = os.path.join(OUT_DIR, "max-golden-diamond-poster.png")
VIDEO_PATH = os.path.join(OUT_DIR, "max-golden-diamond-env.mp4")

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


def make_brushed_gold_mat(name="BrushedGold", base=(0.90, 0.69, 0.28, 1.0), rough=0.26):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    set_socket(bsdf, "Base Color", base)
    set_socket(bsdf, "Metallic", 1.0)
    set_socket(bsdf, "Roughness", rough)
    set_socket(bsdf, "Specular IOR Level", 0.65)
    set_socket(bsdf, "Coat Weight", 0.25)
    set_socket(bsdf, "Coat Roughness", 0.14)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (2.0, 14.0, 2.0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Roughness"].default_value = 0.55

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (max(0.16, rough - 0.06), max(0.16, rough - 0.06), max(0.16, rough - 0.06), 1.0)
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = (min(0.40, rough + 0.08), min(0.40, rough + 0.08), min(0.40, rough + 0.08), 1.0)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.018
    bump.inputs["Distance"].default_value = 0.002

    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_dark_steel_mat(name="DarkSteel"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", (0.48, 0.54, 0.62, 1.0))
    set_socket(bsdf, "Metallic", 0.90)
    set_socket(bsdf, "Roughness", 0.28)
    return mat


def make_atrium_glass_mat(name="AtriumGlass"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", (0.28, 0.22, 0.14, 1.0))
    set_socket(bsdf, "Metallic", 0.35)
    set_socket(bsdf, "Roughness", 0.03)
    set_socket(bsdf, "Alpha", 0.11)
    set_socket(bsdf, "Specular IOR Level", 0.95)
    set_socket(bsdf, "Coat Weight", 0.9)
    set_socket(bsdf, "Coat Roughness", 0.02)
    return mat


def make_diamond_mat(name="DiamondCrystal"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", (0.94, 0.97, 1.0, 1.0))
    set_socket(bsdf, "Metallic", 0.4)
    set_socket(bsdf, "Roughness", 0.04)
    set_socket(bsdf, "Emission Color", (0.95, 0.97, 1.0, 1.0))
    set_socket(bsdf, "Emission Strength", 2.4)
    return mat


def make_emissive_mat(name, color, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", color)
    set_socket(bsdf, "Emission Color", color)
    set_socket(bsdf, "Emission Strength", strength)
    set_socket(bsdf, "Roughness", 0.2)
    return mat


def make_skyscraper_mat(name, seed=0.0, warm_bias=0.68, scale_x=3.5, scale_z=2.2):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    set_socket(bsdf, "Base Color", (0.09, 0.115, 0.16, 1.0))
    set_socket(bsdf, "Metallic", 0.72)
    set_socket(bsdf, "Roughness", 0.16)
    set_socket(bsdf, "Specular IOR Level", 0.9)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Location"].default_value = (seed * 3.7, seed * 1.9, seed * 2.3)

    # Combine X+Y so all four vertical walls show crisp illuminated curtain-wall floors
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    add_xy = nt.nodes.new("ShaderNodeMath")
    add_xy.operation = 'ADD'
    comb = nt.nodes.new("ShaderNodeCombineXYZ")

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Scale"].default_value = scale_x * 0.62
    brick.inputs["Mortar Size"].default_value = 0.11
    brick.inputs["Mortar Smooth"].default_value = 0.015
    brick.inputs["Bias"].default_value = 0.0
    brick.inputs["Brick Width"].default_value = 0.65
    brick.inputs["Row Height"].default_value = 0.42
    brick.inputs["Color1"].default_value = (0.0, 0.0, 0.0, 1.0)
    brick.inputs["Color2"].default_value = (1.0, 1.0, 1.0, 1.0)
    brick.inputs["Mortar"].default_value = (0.0, 0.0, 0.0, 1.0)

    # Broad horizontal floor bands + varied office lights
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = 'F1'
    vor.inputs["Scale"].default_value = 0.92
    vor.inputs["Randomness"].default_value = 0.05

    noise_floor = nt.nodes.new("ShaderNodeTexNoise")
    noise_floor.inputs["Scale"].default_value = 0.55
    noise_floor.inputs["Detail"].default_value = 2.0

    ramp_on = nt.nodes.new("ShaderNodeValToRGB")
    ramp_on.color_ramp.elements[0].position = 0.18
    ramp_on.color_ramp.elements[0].color = (0.14, 0.18, 0.26, 1.0)  # unlit cool twilight glass reflection
    ramp_on.color_ramp.elements[1].position = max(0.32, 0.86 - warm_bias * 0.42)
    ramp_on.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

    ramp_col = nt.nodes.new("ShaderNodeValToRGB")
    ramp_col.color_ramp.elements[0].position = 0.0
    ramp_col.color_ramp.elements[0].color = (1.0, 0.68, 0.30, 1.0)  # warm tungsten
    e_mid = ramp_col.color_ramp.elements.new(0.55)
    e_mid.color = (0.98, 0.84, 0.58, 1.0)  # soft office gold
    ramp_col.color_ramp.elements[2].position = 0.86
    ramp_col.color_ramp.elements[2].color = (0.58, 0.74, 0.96, 1.0)  # cool skylight office blue

    # Curtain-wall glass base (never pure black)
    em_mask = nt.nodes.new("ShaderNodeMix")
    em_mask.data_type = 'RGBA'
    em_mask.blend_type = 'MULTIPLY'
    em_mask.inputs["Factor"].default_value = 1.0

    mult_col = nt.nodes.new("ShaderNodeMix")
    mult_col.data_type = 'RGBA'
    mult_col.blend_type = 'MULTIPLY'
    mult_col.inputs["Factor"].default_value = 1.0

    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["X"], add_xy.inputs[0])
    nt.links.new(sep.outputs["Y"], add_xy.inputs[1])
    nt.links.new(add_xy.outputs["Value"], comb.inputs["X"])
    nt.links.new(sep.outputs["Z"], comb.inputs["Y"])
    nt.links.new(comb.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(comb.outputs["Vector"], vor.inputs["Vector"])
    nt.links.new(comb.outputs["Vector"], noise_floor.inputs["Vector"])
    nt.links.new(vor.outputs["Color"], ramp_on.inputs["Fac"])
    nt.links.new(noise_floor.outputs["Fac"], ramp_col.inputs["Fac"])
    nt.links.new(brick.outputs["Color"], em_mask.inputs["A"])
    nt.links.new(ramp_on.outputs["Color"], em_mask.inputs["B"])
    nt.links.new(em_mask.outputs["Result"], mult_col.inputs["A"])
    nt.links.new(ramp_col.outputs["Color"], mult_col.inputs["B"])
    nt.links.new(mult_col.outputs["Result"], bsdf.inputs["Emission Color"])
    set_socket(bsdf, "Emission Strength", 1.42)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_beam(p1, p2, width, depth, mat, name="Beam"):
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-4:
        return None
    mid = (v1 + v2) * 0.5
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(width, depth, length), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(width, depth) * 0.14, segments=2, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = mid
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = diff.to_track_quat('Z', 'Y')
    obj.data.materials.append(mat)
    return obj


def build_diamond_truss_ring(y_pos, inner_r, outer_r, thickness, num_struts, gold_mat, glass_mat, diamond_mat=None):
    # Four diamond corners (top, right, bottom, left) in X-Z plane
    def corners(r, y):
        return [
            Vector((0.0, y, r)),
            Vector((r, y, 0.0)),
            Vector((0.0, y, -r)),
            Vector((-r, y, 0.0)),
        ]

    in_c = corners(inner_r, y_pos)
    out_c = corners(outer_r, y_pos)
    for i in range(4):
        ni = (i + 1) % 4
        # Inner and outer twin chords (creates thick architectural depth)
        for dy in (-thickness * 0.42, thickness * 0.42):
            add_beam(in_c[i] + Vector((0, dy, 0)), in_c[ni] + Vector((0, dy, 0)), 0.15, 0.22, gold_mat, f"InChord_{i}")
            add_beam(out_c[i] + Vector((0, dy, 0)), out_c[ni] + Vector((0, dy, 0)), 0.19, 0.26, gold_mat, f"OutChord_{i}")

        # Warren diagonal web cross-bracing between inner and outer chords
        for s in range(num_struts):
            t0 = s / num_struts
            t1 = (s + 0.5) / num_struts
            t2 = (s + 1.0) / num_struts
            pi0 = in_c[i].lerp(in_c[ni], t0)
            po1 = out_c[i].lerp(out_c[ni], t1)
            pi2 = in_c[i].lerp(in_c[ni], t2)
            po0 = out_c[i].lerp(out_c[ni], t0)
            add_beam(pi0, po0, 0.09, 0.11, gold_mat, f"WebV_{i}_{s}")
            add_beam(pi0, po1, 0.085, 0.10, gold_mat, f"WebA_{i}_{s}")
            add_beam(po1, pi2, 0.085, 0.10, gold_mat, f"WebB_{i}_{s}")

            # Subtle depth lacing across Y thickness
            add_beam(pi0 + Vector((0, -thickness * 0.42, 0)), pi0 + Vector((0, thickness * 0.42, 0)), 0.07, 0.08, gold_mat, f"TieI_{i}_{s}")
            add_beam(po0 + Vector((0, -thickness * 0.42, 0)), po0 + Vector((0, thickness * 0.42, 0)), 0.08, 0.09, gold_mat, f"TieO_{i}_{s}")

            # Cut diamond accent beads along the inner bezel edge
            if diamond_mat is not None and s % 1 == 0:
                bm_d = bmesh.new()
                bmesh.ops.create_icosphere(bm_d, subdivisions=1, radius=0.052)
                dm = bpy.data.meshes.new(f"Diam_{i}_{s}")
                bm_d.to_mesh(dm)
                bm_d.free()
                do = bpy.data.objects.new(f"Diam_{i}_{s}", dm)
                do.location = pi0 + Vector((0, -thickness * 0.50, 0))
                do.data.materials.append(diamond_mat)
                bpy.context.collection.objects.link(do)

        # Glazing strip inside truss ring
        mesh = bpy.data.meshes.new(f"GlassPanel_{i}")
        bm = bmesh.new()
        v0 = bm.verts.new(in_c[i])
        v1 = bm.verts.new(in_c[ni])
        v2 = bm.verts.new(out_c[ni])
        v3 = bm.verts.new(out_c[i])
        bm.faces.new((v0, v1, v2, v3))
        bm.to_mesh(mesh)
        bm.free()
        go = bpy.data.objects.new(f"GlassPanel_{i}", mesh)
        go.data.materials.append(glass_mat)
        bpy.context.collection.objects.link(go)


def build_skybridge(side, gold_mat, glass_mat, led_mat):
    # Elevated glass-railed walkway leading into the lower atrium edges
    s = side  # -1 left, +1 right
    p_start = Vector((s * 12.5, -1.5, -3.9))
    p_end = Vector((s * 3.1, 4.2, -3.1))
    add_beam(p_start + Vector((0, -0.8, 0)), p_end + Vector((0, -0.8, 0)), 0.16, 0.24, gold_mat, f"BridgeDeckA_{s}")
    add_beam(p_start + Vector((0, 0.8, 0)), p_end + Vector((0, 0.8, 0)), 0.16, 0.24, gold_mat, f"BridgeDeckB_{s}")
    add_beam(p_start + Vector((0, -0.8, 0.95)), p_end + Vector((0, -0.8, 0.95)), 0.08, 0.08, gold_mat, f"BridgeRailA_{s}")
    add_beam(p_start + Vector((0, 0.8, 0.95)), p_end + Vector((0, 0.8, 0.95)), 0.08, 0.08, gold_mat, f"BridgeRailB_{s}")
    add_beam(p_start + Vector((0, 0, -0.08)), p_end + Vector((0, 0, -0.08)), 1.55, 0.18, gold_mat, f"BridgeFloor_{s}")
    add_beam(p_start + Vector((0, -0.78, 0.06)), p_end + Vector((0, -0.78, 0.06)), 0.05, 0.05, led_mat, f"BridgeLedA_{s}")
    add_beam(p_start + Vector((0, 0.78, 0.06)), p_end + Vector((0, 0.78, 0.06)), 0.05, 0.05, led_mat, f"BridgeLedB_{s}")
    for k in range(11):
        t = k / 10.0
        for dy in (-0.8, 0.8):
            b0 = p_start.lerp(p_end, t) + Vector((0, dy, 0.0))
            b1 = b0 + Vector((0, 0, 0.95))
            add_beam(b0, b1, 0.05, 0.05, gold_mat, f"Post_{s}_{k}")


def build_diagrid_tower(loc, width, depth, height, glass_mat, steel_mat):
    # Iconic left-side diamond-steel skyscraper (inspired by reference image)
    x0, y0, z0 = loc
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x0, y0, z0 + height * 0.5))
    core = bpy.context.active_object
    # Apply world-scale dimensions directly in edit mesh so Object coords equal meters
    t_scale = (width, depth, height)
    core.scale = t_scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    core.data.materials.append(glass_mat)

    levels = 9
    dz = height / levels
    hw = width * 0.52
    hd = depth * 0.52
    for lv in range(levels):
        za = z0 + lv * dz
        zb = za + dz
        # Front face diagrid
        for side_y in (y0 - hd, y0 + hd):
            p_bl = (x0 - hw, side_y, za)
            p_br = (x0 + hw, side_y, za)
            p_tm = (x0, side_y, zb)
            add_beam(p_bl, p_tm, 0.22, 0.22, steel_mat)
            add_beam(p_br, p_tm, 0.22, 0.22, steel_mat)
            add_beam((x0, side_y, za), (x0 - hw, side_y, zb), 0.22, 0.22, steel_mat)
            add_beam((x0, side_y, za), (x0 + hw, side_y, zb), 0.22, 0.22, steel_mat)
            add_beam(p_bl, p_br, 0.16, 0.18, steel_mat)
        # Side face diagrid facing center
        for side_x in (x0 - hw, x0 + hw):
            add_beam((side_x, y0 - hd, za), (side_x, y0, zb), 0.22, 0.22, steel_mat)
            add_beam((side_x, y0 + hd, za), (side_x, y0, zb), 0.22, 0.22, steel_mat)


def build_skyline():
    random.seed(42)
    steel_diag = make_dark_steel_mat("DiagridSteel")
    # Hero left diagrid tower — clearly silhouetted against dusk sky (Hearst Tower vibe)
    diag_glass = make_skyscraper_mat("DiagGlass", seed=1.1, warm_bias=0.80, scale_x=1.6, scale_z=1.5)
    build_diagrid_tower((-17.2, 26.5, -14.0), 8.6, 8.6, 28.5, diag_glass, steel_diag)

    # Flanking & deep financial district towers with varied heights leaving visible twilight sky
    towers = [
        # (x, y, w, d, h, seed, warm_bias)
        (15.2, 24.0, 10.5, 9.0, 30.0, 2.3, 0.84),
        (25.0, 19.0, 8.5, 9.0, 27.0, 3.1, 0.72),
        (-28.5, 24.0, 8.0, 8.0, 22.0, 4.4, 0.66),
        (6.4, 39.0, 7.6, 7.6, 25.0, 5.2, 0.74),
        (-4.5, 43.0, 8.2, 8.2, 21.5, 6.7, 0.62),
        (16.0, 43.0, 10.0, 9.0, 31.0, 7.9, 0.72),
        (-16.5, 46.0, 10.0, 8.5, 24.0, 8.6, 0.60),
        (1.0, 57.0, 11.0, 9.0, 27.0, 9.4, 0.64),
        (27.5, 39.0, 9.0, 9.0, 28.0, 10.8, 0.66),
        (-29.0, 42.0, 9.0, 8.5, 20.0, 11.2, 0.56),
    ]
    for idx, (tx, ty, tw, td, th, seed, wb) in enumerate(towers):
        tm = make_skyscraper_mat(f"TowerMat_{idx}", seed=seed, warm_bias=wb, scale_x=1.5 + (idx % 3) * 0.4, scale_z=1.3 + (idx % 2) * 0.4)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(tx, ty, -14.0 + th * 0.5))
        t_obj = bpy.context.active_object
        t_obj.name = f"Skyscraper_{idx}"
        t_obj.scale = (tw, td, th)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        t_obj.data.materials.append(tm)

    # Dark wet avenue plane far below reflecting glowing skyline
    bpy.ops.mesh.primitive_plane_add(size=140.0, location=(0.0, 24.0, -14.0))
    ground = bpy.context.active_object
    g_mat = bpy.data.materials.new("WetAsphalt")
    g_mat.use_nodes = True
    bsdf = g_mat.node_tree.nodes.get("Principled BSDF")
    set_socket(bsdf, "Base Color", (0.025, 0.028, 0.036, 1.0))
    set_socket(bsdf, "Metallic", 0.35)
    set_socket(bsdf, "Roughness", 0.14)
    ground.data.materials.append(g_mat)


def setup_world_and_lights():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("DuskWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.05

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.24, 0.16, 0.11, 1.0)  # warm golden-bronze urban dusk horizon
    e_mid = ramp.color_ramp.elements.new(0.28)
    e_mid.color = (0.10, 0.11, 0.15, 1.0)  # moody slate-blue twilight sky
    ramp.color_ramp.elements[2].position = 0.72
    ramp.color_ramp.elements[2].color = (0.03, 0.036, 0.055, 1.0)  # deep twilight zenith

    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Dramatic architectural grazing lights for deep metallic gold contrast
    def add_area(name, loc, rot_deg, color, energy, size):
        bpy.ops.object.light_add(type='AREA', location=loc, rotation=[math.radians(a) for a in rot_deg])
        lt = bpy.context.active_object
        lt.name = name
        lt.data.color = color
        lt.data.energy = energy
        lt.data.size = size
        if hasattr(lt, "visible_camera"):
            lt.visible_camera = False
        return lt

    add_area("KeyGoldL", (-10.5, -5.5, 6.2), (56, 0, -56), (1.0, 0.78, 0.38), 1150.0, 6.5)
    add_area("KeyGoldR", (10.5, -5.0, 4.2), (62, 0, 58), (1.0, 0.72, 0.32), 920.0, 6.0)
    add_area("RimDiamondTop", (0.0, -4.0, 12.0), (16, 0, 0), (0.82, 0.90, 1.0), 1050.0, 8.0)
    add_area("FillWarmLow", (0.0, -2.0, -8.5), (146, 0, 0), (1.0, 0.70, 0.32), 620.0, 9.0)
    add_area("BackAtriumGlow", (0.0, 11.5, 1.5), (-90, 0, 0), (1.0, 0.80, 0.46), 880.0, 8.5)
    add_area("CityRimDiag", (-12.0, 16.0, 4.0), (75, 0, -18), (0.68, 0.80, 1.0), 1400.0, 11.0)


def setup_compositor(scene):
    scene.use_nodes = True
    nt = scene.node_tree
    if nt is None:
        return
    rl = next((n for n in nt.nodes if n.type == 'R_LAYERS'), None)
    comp = next((n for n in nt.nodes if n.type == 'COMPOSITE'), None)
    if rl and comp:
        glare = nt.nodes.new("CompositorNodeGlare")
        glare.glare_type = 'FOG_GLOW'
        glare.quality = 'HIGH'
        if "Threshold" in glare.inputs:
            glare.inputs["Threshold"].default_value = 1.1
        elif hasattr(glare, "threshold"):
            glare.threshold = 1.1
        if "Mix" in glare.inputs:
            glare.inputs["Mix"].default_value = -0.55
        elif hasattr(glare, "mix"):
            glare.mix = -0.55
        nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
        nt.links.new(glare.outputs["Image"], comp.inputs["Image"])


def setup_camera_and_motion(total_frames=96):
    bpy.ops.object.camera_add(location=(0.0, -15.8, -0.30), rotation=(math.radians(90.0), 0.0, 0.0))
    cam = bpy.context.active_object
    cam.name = "HeroCamera"
    cam.data.lens = 21.0
    cam.data.clip_end = 300.0
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 16.0
    cam.data.dof.aperture_fstop = 4.8
    bpy.context.scene.camera = cam

    # Seamless looping cinematic parallax glide (frame 1 == frame total_frames+1)
    for f in range(1, total_frames + 1):
        t = (f - 1) / total_frames
        ang = t * math.tau
        cam.location.x = math.sin(ang) * 0.95
        cam.location.y = -15.8 + (1.0 - math.cos(ang)) * 0.65
        cam.location.z = -0.28 + math.sin(ang * 2.0) * 0.16
        # Always look straight through the diamond core toward the skyline
        direction = Vector((0.0, 8.5, 0.15)) - cam.location
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        cam.keyframe_insert(data_path="location", frame=f)
        cam.keyframe_insert(data_path="rotation_euler", frame=f)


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
    scene.view_settings.exposure = -0.45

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

    gold_mat = make_brushed_gold_mat("BrushedGoldHero", (0.94, 0.72, 0.28, 1.0), 0.22)
    gold_warm = make_brushed_gold_mat("BrushedGoldDeep", (0.80, 0.56, 0.20, 1.0), 0.28)
    glass_mat = make_atrium_glass_mat()
    diam_mat = make_diamond_mat()
    led_mat = make_emissive_mat("WarmLED", (1.0, 0.80, 0.44, 1.0), 4.2)

    # Triple nested monumental golden diamond-lattice truss rings
    build_diamond_truss_ring(y_pos=-1.6, inner_r=5.2, outer_r=7.8, thickness=0.95, num_struts=10, gold_mat=gold_mat, glass_mat=glass_mat, diamond_mat=diam_mat)
    build_diamond_truss_ring(y_pos=2.2, inner_r=4.2, outer_r=6.6, thickness=0.80, num_struts=8, gold_mat=gold_warm, glass_mat=glass_mat, diamond_mat=diam_mat)
    build_diamond_truss_ring(y_pos=6.2, inner_r=3.2, outer_r=5.3, thickness=0.65, num_struts=6, gold_mat=gold_mat, glass_mat=glass_mat, diamond_mat=None)

    # Symmetrical elevated glass-and-gold skybridges
    build_skybridge(-1, gold_mat, glass_mat, led_mat)
    build_skybridge(1, gold_mat, glass_mat, led_mat)

    # Diagonal connecting atrium ribs tying the 3 diamond frames in 3D space
    for (x, z) in [(0, 5.2), (5.2, 0), (0, -5.2), (-5.2, 0)]:
        p1 = (x, -1.6, z)
        p2 = (x * 0.62, 6.2, z * 0.62)
        add_beam(p1, p2, 0.14, 0.14, gold_mat, "AtriumTie")

    build_skyline()
    setup_world_and_lights()
    try:
        setup_compositor(scene)
    except Exception as exc:
        print("Compositor skipped:", exc)
    setup_camera_and_motion(96)
    configure_render(scene, MODE)

    if MODE == "preview":
        bpy.ops.render.render(write_still=True)
        print("PREVIEW_DONE:", PREVIEW_PATH)
    else:
        bpy.ops.render.render(animation=True)
        print("VIDEO_DONE:", VIDEO_PATH)


if __name__ == "__main__":
    main()
