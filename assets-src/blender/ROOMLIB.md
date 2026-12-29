# roomlib: how to build a room

`roomlib.py` models, lights, bakes and exports the rooms described in `docs/assets.md` ("Rooms"). `room_study.py` is the reference room.

| File | Runs in | Job |
| --- | --- | --- |
| `roomlib.py` | Blender 5.2 (geometry part also in system Python) | geometry, materials, light rigs, baking, panoramas, GLB writer, GLB check |
| `roompost.py` | system Python (numpy, scipy, Pillow) | denoising with Blender's own OIDN library, island padding, encoding to WebP |
| `roomtex.py` | system Python | small texture helpers (noise, normal maps, WebP) |
| `<room>_textures.py` | system Python | embedded `own:` textures of one room |
| `room_<id>.py` | Blender | the room itself |
| `roomcheck.py` | system Python | checks the shipped light data: brightness, clipping, atlas overlaps, and whether lightmaps and panoramas share one exposure |
| `roomview.html` | browser | WebGL check of the shipped files with lightmaps, panoramas and shared materials |

```
python study_textures.py                                   # once, or after a plate changed
BL="C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"
Q="node slot.mjs --limit 480 --"                               # the shared queue; every Blender job goes through it
$Q "$BL" --background --factory-startup --python room_study.py -- --stage preview --rig day,evening --views main,left --samples 64 --scale .6
$Q "$BL" ... room_study.py -- --stage bake,export,env,thumb,check --samples 512      # the whole delivery, --limit 1500
$Q "$BL" ... room_study.py -- --stage post --rig day           # only GAIN or glow values changed
python roomcheck.py study                                      # light data of the shipped files
```

Stages may be combined with commas and then share one Blender process. The queue is not first come, first served, and a place in it can take ten minutes to get, so ask for as much as possible at once: many preview views in one go, and the whole delivery in one go.

Previews go to `assets-src/renders/<id>/`, raw bakes to `assets-src/renders/<id>/cache/`, shipped files to `public/assets/rooms/<id>/`.
Bake, panoramas and export must come from the same geometry. `build()` is seeded, so separate runs give the same room. After any change to geometry, bake **and** export again: the lightmap atlas moves.

## Frame and units

Author everything in the final glTF frame: metres, +Y up, +Z towards the viewer, y = 0 under the tank, floor at `FLOOR` = -0.75. The library converts to Blender's frame when it makes meshes and places lights and cameras. You never write Blender coordinates.

Wall parts use a local frame: origin at the bottom left, +X to the right, +Y up, +Z into the room. Place them with one matrix per wall:

```python
back  = T(-X, F, ZB)               # +X stays +X
left  = T(-X, F, ZF) @ RY(90)      # local x runs from the front to the back
right = T( X, F, ZB) @ RY(-90)     # local x runs from the back to the front
front = T( X, F, ZF) @ RY(180)
```

## Geo

All builders return a `Geo`: polygons with UV0, lightmap coordinates, chart ids, welding groups, material, smoothing angle, lightmap density and vertex colour. Useful calls: `merge(a, b, [c, d])`, `g.at(x, y, z, ry=, rx=, rz=)`, `g.tf(A, B)` (B first), `g.set(mat=, density=, col=)`, `g.jitter_uv()`, `g.copy()` (new charts), `g.bounds()`, `g.tris`.

* **UV0** is in metres, V along the grain. Pieces get a random offset, so two stiles never show the same wood. `own:` materials with `tile=0` use UV0 as plain 0..1 coordinates (pictures, rugs, atlases).
* **Lightmap charts** are analytic: each builder lays out its own surface by arc length, so there is no unwrapping step and no overlap. `pack_lightmap` scales charts by `Geo.dens x tank_density(position)`, packs them with a skyline packer and keeps 3 px around each one. Pass `density=` to a builder to spend more or fewer texels.
* **Normals** are corner normals weighted by face area and limited by the smoothing angle, computed per part. One chamfer segment therefore already shades as a rounded edge.

Triangle counts are printed by `finish()`. The contract allows 220,000.

## Builders

Primitives: `grid` (any quad sheet), `quad`, `polygon`, `rbox` (eased box; `skip="-z -y"` drops hidden faces), `lathe` (turnings), `tube` (bars, cords, piping), `sphere`, `softbox` (upholstery).

Mouldings: a profile is a list of (out, up) points from bottom to top. `PROFILES` holds `baseboard`, `skirt_tall`, `chair_rail`, `crown`, `crown_small`, `picture_rail`, `bead`, `plaster_cove`; build your own with `quarter`, `ogee`, `arc_pts`, `_clean`. `sweep(path, profile, mat, up=, closed=)` mitres the corners and gives each run its own grain. The moulding stands out on the side `direction x up`: walk the left wall front to back, the back wall left to right, the right wall back to front. `frame_rect` sweeps a mitred frame that faces +Z.

Floors of single pieces (`plank_floor`, `herringbone_floor`, `tile_floor`) bring their own closed bed, so nothing shines through the joints. `tile_floor` has light plaster grout; pass `grout=` for darker joints.

Architecture: `wall` (with openings), `panelling` and `fielded_panel` (`panel=` sets a different wood for the fields), `pilaster`, `dentils`, `plank_floor`, `herringbone_floor`, `tile_floor`, `sash_window`, `curtain`, `curtain_pole`, `panelled_door`.

Furniture and props: `book`, `fill_shelf`, `bookcase`, `SpineAtlas`, `club_chair`, `side_table`, `bankers_lamp`, `table_lamp` (also as a floor lamp), `wall_sconce`, `picture`, `picture_light`, `globe`, `longcase_clock`, `vase` (`VASES`), `branches`, `ornament_box`.

`SpineAtlas` reads `books.json` written by `study_textures.py books`; other rooms can reuse the study atlas (`assets-src/renders/study/tex/books*`) with their own `own:books` entry.

## Materials

`mat:<id>` is read from `public/assets/materials/<id>` and `index.json`. Its textures are not exported. Everything else is an `own:<name>` entry in the room's `OWN` dictionary:

```python
"own:silk-shade": dict(color="#d9c7a2", rough=.8, double=True, glow={"evening": (6.4, 4.1, 2.2)}, light=True)
```

Keys: `color`, `rough`, `metal`, `coat`, `coat_rough`, `sheen`, `albedo`/`normal`/`orm` (WebP paths, embedded as they are), `tile`, `nscale`, `alpha`, `double`, `vcol`, `glass`, `bake`, `shadow`, `unlit`, `glow`, `light`.

**Glow.** Lit shades, bulbs and the view outside a window are not emissive materials. Their light is written into the lightmap: `glow[rig]` is the irradiance (0 to 8) that the finished lightmap shows there, multiplied by the vertex colour, so an app that only multiplies albedo by lightmap shows them correctly lit in each light mood. `light=True` lets the glow also light the room in Cycles. `bake=False` surfaces (glass, bulbs, backdrop) get only their glow, `shadow=False` lets light pass.

## Light

* `rig_day(windows, sky=, sun_dir=, ...)`: overcast sky through portals, optional hazy sun.
* `rig_dusk(windows)`: blue remainder of the day for the evening rig. Add lamps with `point` and `area`.
* `rig_glow()`: the tank lamp of the contract plus a dim water box and a stand proxy that shades the floor.
* `GAIN[rig]` scales a finished rig. Light is linear, so changing a gain needs only `roompost.py`, not a new bake. `glow` values are final and are not scaled.

`area` takes a radiance, so resizing a light changes its power and not its brightness. All lights are hidden from the camera and from reflections; model a visible source and give it a `glow`.

## Shipped light data

* `day`, `evening`, `glow` `.webp`: true irradiance E. A white wall reflects E / pi. In three.js set it as `lightMap` with `lightMapIntensity = 1`; the standard material divides by pi itself. Decode with `8 * v^2.2` (not sRGB: set `NoColorSpace` and decode in the shader).
* The three maps are separate lights and may be added in any mix.
* `env-*.webp`: linear radiance in the same encoding. The image centre looks along +X, u = 0.75 along +Z, which is three.js `EquirectangularReflectionMapping`.
* The lightmap already holds all diffuse light, bounces included. With `scene.environment` set, three.js adds the diffuse part of the environment on top. Remove `irradiance += getIBLIrradiance( geometryNormal );` from the `lights_fragment_maps` chunk for room materials (see `roomview.html`), otherwise the room looks flat and too bright.
* One panorama cannot know that a shelf corner is dark. `roomview.html` scales reflections with the local irradiance, which removes the plastic sheen in shadows.
* UVs follow glTF: load these textures with `flipY = false` when they are used with `TEXCOORD_1`. Panoramas keep the three.js default.
* `room.glb` uses `KHR_mesh_quantization` and `EXT_texture_webp`, both built into three's `GLTFLoader`. `COLOR_0` exists only on `own:books`: a tint per book, stored divided by 1.25.

### One exposure for everything

All five images of a room, and all rooms among each other, have to fit together:

* `GAIN[rig]` is applied to the lightmap and to the panorama of that rig alike. `roomcheck.py <room>` proves it: it shoots rays from the panorama position into the shipped `room.glb` and compares the panorama with albedo x lightmap / pi. Matte materials (plaster, fabric, wallpaper, rug) must come out between about 0.8 and 1.25. Polished wood and floors read higher, because the panorama also holds their reflections.
* Aim for a mean panorama radiance of 0.06 to 0.15 **by day and in the evening**. The app meters on that mean. A room whose evening light sits in a few hot pools has a normal mean and still looks black, because everything else is far below it. Give the evening rig enough soft warm light (an `area` behind the viewer and one under the ceiling) that the median E seen from the tank reaches at least a third of the daylight median, and keep lamp pools below 8.
* `rig_glow()` is used as it is, with `GAIN["glow"] = 1`, in every room. Its panel has a radiance of 18, which brings the wall behind the tank just below the top of the encoding.

## Thumbnail

`placeholder_tank(own, wood, panel, gain, lamp, layout)` adds a stand, a glass tank with sand and water and a lamp to the current scene, and places finished plants, stones and fish from `public/assets` with `import_glb`. Files that do not exist are skipped. Nothing of it is exported.

## Hints

* `probe(room, rig, material, low, high)` prints the irradiance on a material inside a box. Use it to set `GAIN`.
* The garden view is a large backdrop 5 m outside the windows, so the bounds of `room.glb` are much larger than the room.
* Panelling, door leaves and window reveals have open backs. Put a plain wall behind them, or the sky shines through the joints as thin white lines.
* A 4096 px bake with 384 samples takes one to five minutes on the RTX 5090, depending on what else is running. With 20 jobs on the card a stage can stall for half an hour; start it when about 9 GB of video memory is free, one stage at a time.
* `roompost.clean` runs before the denoiser: it clamps fireflies, smooths strips narrower than 15 texels along their length and pads with local means. It relies on the packer's gutter of 6 texels, so do not lower that. Without it, thin edges get speckles.
* Python's `http.server` refuses connections when a page asks for 30 textures at once. `roomview.html` tries again; an app served by it may miss textures.
* Look at renders at eye height from the orbit in the contract, not only from the front.
* Dark rooms need a gain of 8 to 15 for daylight. Aim for an irradiance around 0.6 to 1 on the wall behind the tank and keep the brightest floor patch below 8.
* The shared mahogany was regraded to a natural brown. Textures derived from a shared material (`study_textures.py mahogany flame leather`) must be made again when that material changes.
* Flame veneer belongs in panels. Frames and mouldings need straight grain, otherwise the wood looks printed.
* Keep the clear box free: x -1.2..1.2, y -0.75..1.1, z -0.45..2.6. `--stage check` lists vertices inside it (a rug may lie on the floor).
