"""Generates packages/content/src/maps/saltworks.json, the first bomb map.

Layout (top view, +Z is south): attackers spawn south, defenders north. Site A is west, site B east
(with a raised loading dock). Each site is reached through a main corridor from the attacker side,
a shared mid courtyard, and a back route from defender spawn. Re-run after editing; the output is
ordinary map JSON that the editor (Phase 5) will open directly.
"""
import json, os

M = {"floor": 0, "concrete": 1, "brick": 2, "grate": 3, "hazard": 4, "steel": 5, "teal": 6, "red": 7}
brushes, props, markers = [], [], []

def box(id, x0, x1, z0, z1, h=6.0, y0=0.0, mat=None, **kw):
    b = {"id": id, "shape": "box", "pos": [(x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2], "size": [x1 - x0, h, z1 - z0],
         "mat": mat or {"all": M["concrete"]}}
    b.update(kw)
    brushes.append(b)

def decal(id, x0, x1, z0, z1, mat):
    box(id, x0, x1, z0, z1, h=0.02, y0=0.005, mat={"all": M[mat]}, collides=False, blocksBullets=False)

def prop(id, prefab, x, z, y=0.0, rot=0):
    props.append({"id": id, "prefab": prefab, "pos": [x, y, z], "rotY": rot})

# Ground and boundary.
box("floor", -32, 32, -38, 38, h=1, y0=-1, mat={"all": M["concrete"], "top": M["floor"]})
box("wall_n", -33, 33, -39, -38, h=8, mat={"all": M["brick"]})
box("wall_s", -33, 33, 38, 39, h=8, mat={"all": M["brick"]})
box("wall_w", -33, -32, -38, 38, h=8, mat={"all": M["brick"]})
box("wall_e", 32, 33, -38, 38, h=8, mat={"all": M["brick"]})

# Buildings that shape the lanes.
box("block_mid_w", -14, -4, -2, 22, mat={"all": M["brick"], "top": M["steel"]})
box("block_mid_e", 4, 14, -2, 22, mat={"all": M["brick"], "top": M["steel"]})
box("block_back_w", -12, -4, -24, -10, mat={"all": M["concrete"]})
box("block_back_e", 4, 12, -24, -10, mat={"all": M["concrete"]})
box("block_a_main", -32, -20, 4, 14, mat={"all": M["brick"]})
box("block_b_main", 20, 32, 4, 14, mat={"all": M["brick"]})
# Doorway lintels over the main corridors (walk under, shoot through the gap).
box("lintel_a", -20, -14, 4, 5, h=2, y0=3.2, mat={"all": M["steel"]})
box("lintel_b", 14, 20, 4, 5, h=2, y0=3.2, mat={"all": M["steel"]})

# Site B loading dock: raised platform with stairs up from the courtyard side.
box("dock_b", 22, 30, -20, -12, h=1.4, mat={"all": M["concrete"], "top": M["grate"]})
brushes.append({"id": "dock_b_stairs", "shape": "stairs", "pos": [20.5, 0.7, -16], "size": [4, 1.4, 3], "rotY": 90,
                "steps": 4, "mat": {"all": M["concrete"], "top": M["grate"]}})
# Site A: low wall splitting the site.
box("a_wall", -26, -22, -13, -12.4, h=1.3, mat={"all": M["concrete"], "top": M["hazard"]})

# Floor markings.
decal("site_a_mark", -26, -16, -17, -7, "red")
decal("site_b_mark", 16, 26, -17, -7, "teal")
decal("mid_stripe", -0.15, 0.15, -2, 22, "hazard")

# Cover.
prop("a_crate_1", "crate_large", -18, -9)
prop("a_crate_2", "crate_small", -18, -9, y=1.6, rot=15)
prop("a_crate_3", "crate_large", -24, -16)
prop("a_barrel_1", "barrel", -16.8, -15.5)
prop("a_main_barrier", "barrier_concrete", -17, 0)
prop("b_container", "container_short", 18.5, -9)
prop("b_crate_1", "crate_large", 24, -16, y=1.4)
prop("b_crate_2", "crate_small", 24, -16, y=3.0, rot=30)
prop("b_main_barrier", "barrier_concrete", 17, 0)
prop("mid_crate_1", "crate_large", 0, 8)
prop("mid_crate_2", "crate_small", 1.3, 8.2, rot=20)
prop("mid_barrier", "barrier_concrete", 0, -6)
prop("court_crate_w", "crate_large", -7, -5)
prop("court_crate_e", "crate_large", 7, -5)
prop("att_barrier_1", "barrier_concrete", -9, 26)
prop("att_barrier_2", "barrier_concrete", 9, 26)
prop("def_barrel_1", "barrel", -20, -28)
prop("def_barrel_2", "barrel", 20, -28)
prop("def_crate_1", "crate_large", 0, -27)

# Spawns, sites.
for i, x in enumerate([-6, -3, 0, 3, 6]):
    markers.append({"type": "spawn", "id": f"attack_{i + 1}", "team": "attack", "pos": [x, 0, 32], "yaw": 0})
    markers.append({"type": "spawn", "id": f"defend_{i + 1}", "team": "defend", "pos": [x, 0, -32], "yaw": 180})
markers.append({"type": "bombsite", "id": "site_a", "label": "A", "pos": [-21, 0, -12], "size": [10, 4, 10]})
markers.append({"type": "bombsite", "id": "site_b", "label": "B", "pos": [21, 0, -12], "size": [10, 4, 10]})

doc = {
    "format": "pixelstrike.map",
    "version": 1,
    "meta": {"id": "saltworks", "name": "Saltworks", "author": "PIXELSTRIKE", "modes": ["bomb", "tdm"], "gridSize": 0.25},
    "materials": ["floor_tiles", "concrete_wall", "brick_red", "metal_grate", "hazard", "steel_panel", "paint_teal", "paint_red"],
    "brushes": brushes,
    "props": props,
    "markers": markers,
    "environment": {"preset": "industrial-day", "overrides": {}},
}
out = os.path.join(os.path.dirname(__file__), "..", "packages", "content", "src", "maps", "saltworks.json")
with open(out, "w") as f:
    json.dump(doc, f, indent=1)
    f.write("\n")
print(f"wrote {out}: {len(brushes)} brushes, {len(props)} props, {len(markers)} markers")
