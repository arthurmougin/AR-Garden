# Garden of Sanctuary — grass and atmosphere lab V3

This is an isolated experiment; it does not modify the main AR application, source model, or any Open Brush sketches.

## Open
From the repository root, double-click **Start-Grass-Lab.cmd** or run:
```powershell
python experiments/grass-lab/prepare.py
python experiments/grass-lab/extract_dome.py
npm run dev -- --host 127.0.0.1 --port 5188 --strictPort
```
Then open http://127.0.0.1:5188/grass-lab.html. Requires the project's existing Three.js and Vite installation; no new dependencies. Only run extraction again if you want to regenerate the test geometry from the original history asset. The standalone experiment is served using Vite's development server, not deployed to production. Close or hide the tab to stop rendering.

## V3 — enclosed garden atmosphere (18 December 2026)

Vegetation geometry, density, colours, field noise, terrain texture and medium breeze (1.75) remain as validated in V2. The source GLB SHA-256 remains unchanged. V2 is preserved separately in `experiments/grass-lab-v2`.

- The original inner dome is extracted from the source with `extract_dome.py` (7,138 vertices / 14,208 triangles; opening radius ~11.6 m at Y=60.56 m). Its procedural dark wood and ivy material is a provisional artistic study. The bright sky is only visible through the roof aperture. The overhead view automatically hides the enclosure to inspect the scene.
- **Light preset**: sun over memorial hill, central meadow or softer aperture daylight. **Beam direction** is horizontal azimuth, 0° aimed along +X to hill, positive toward +Z; **Tilt from vertical** controls the central ray (0° vertical). **Beam spread** widens the radius as height falls; 4° adds ~3–5 m to the opening radius near the floor. **Ambient bounce light** scales the diffuse illumination (no second direct source); default 155%, max 300%. **Sunbeam** independently controls scattering. Defaults: hill, direction 0°, tilt 46°, spread 4°, ambient 155%, beam visibility 65%.
- Lighting controls update immediately; orientation rebakes the static sun depth/probe field after a 350 ms debounce. Positions, shapes and palette of the grass remain deterministic. Settings persist in the browser's local storage; **Copy light settings** exports a small JSON profile.
- Peripheral analytical fog follows the actual terrain surface height, including behind the hill; density diminishes near the entrance and arid area and is excluded in the mushroom sector. The original jungle mist remains. Scattering colour is linked to ambient light and the aperture mask. Finite analytical cone intersection creates the sunlight shaft without a fullscreen raymarch.
- Pond has shaded body colour varying with underlying terrain depth, four gentle ripple frequencies, Fresnel and an analytical reflection of the actual enclosure/roof opening. No extra reflection pass or true reflected individual geometry; deliberately a lightweight approximation.
- Optional small luminous fungal strand preview, no point lights added. The **actual Open Brush fungal asset** is listed in `assets/open-brush/README.md` under production backlog. Chapter [7.07](https://wanderinginn.com/2020/02/16/7-07/) describes the wooden enclosure, creeping vines, a single roof opening, a sunlit meadow, glowing fungus, and fog circulating while avoiding the fungi. Positions/angle, diffusion, exact visual palette and strand motif remain artistic interpretations.
- Test: `python experiments/grass-lab/smoke-test.py` (optionally `--benchmark`), captures and diagnostics in `previews/v3`. Previous V2 performance measurements below are historical, not V3 benchmarks.

## Controls
- **Field blend (3 + 4):** fine curved blades near the door, crossed irregular tufts through the meadow and distant garden. Deterministic probabilistic transition fixed in world coordinates.
- **Painted ribbons:** opaque curved blades grouped into tufts, with colour gradients and deliberate broad strokes.
- **Wild meadow:** finer, taller, denser blades with spatially correlated maximum height. LOD varies between 7, 3 and 1 triangle per blade.
- **Brush tufts:** four procedurally drawn alpha-cutout grass shapes on crossed cards, alpha-to-coverage when MSAA is supported.
- **Bare terrain:** zero procedural foliage. The 'Original terrain colours' toggle also removes the test ground palette.
- Choose one of several camera positions, or the real 0.90 × 2.00 m opening; its off-axis frustum and lateral/height sliders simulate parallax. It is not a full AR session.
- The benchmark tests every approach at the same camera, density, renderer quality, fog and flowers settings. Keep the tab visible. It reports browser animation-frame cadence and rendered geometry; no claim of actual Pico/iOS AR performance.

- **Growth variation:** controls correlated 1–10 m growth patches (zero disables patch-height variation; individual variance remains).
- **Sun on hill / central meadow / soft aperture:** the single direct source is masked by the roof aperture; reflected ambient is adjustable.
- **Breeze:** medium breeze default 1.75; dry and meadow grass have different amplitudes.

## Scene extraction & regions
`prepare.py` extracts directly from `assets/history/garden.glb` in original metre coordinates, verifies its SHA-256, removes precisely 1,273 pre-existing grass mesh nodes (190-position decoration signature), and excludes the original two sky meshes. It keeps the actual ground, separate arid geometry, pond, path, tree, statues, mushrooms, forest and existing flower placeholders. The tree's temporary ivory colour follows the earlier workshop. Existing Open Brush artwork is not merged yet.

`surface.js` bins the real mesh triangles by XZ position and samples the highest appropriate surface by barycentric interpolation. The actual pond surface is used to reject submerged roots. The separate dry terrain gets its own palette/height/density. The physical pond mask remains exact; path overlap and its signed-distance field are used for sparse organic grass fringes (the middle of the path remains mostly bare). Approximate distance fields, overlapping weights, domain-warped noise and bilinear sampling produce 4–10m transitions for the other artist-defined biome heuristics. The ground palette is mixed in linear colour space, and the shader adds non-periodic world-space low/mid/high frequency noise with derivative-based detail attenuation. No repeating UV texture. All grass is deterministic and static on the CPU; only GPU vertices sway. No grass physics, colliders, interaction or frame-by-frame geometry uploads. Chunks have explicit bounds for frustum culling. Near/far LOD is designed around the door, not a roaming player. Packed instanced attributes total 29 bytes/root or tuft (down from 60); no per-frame buffer upload. The quality-specific instance budgets prevent runaway cost at high density.

`mist.js` uses analytical local fog only: three drifting soft ellipsoids, optical-depth integration approximated at the ray segment midpoint, a shadow-aware scattering colour based on actual local daylight and ambient light, and a conservative world-space rejection for rays clearly outside all volumes. No fullscreen ray marching, screen-space blur, or transparency sorting. The fog density is strongest in the jungle, drifting toward the hill. No bright white fog presets.

`lighting.js` bakes a static 1536² directional depth field once on load. Terrain/props use 4-tap filtering; grass stores a compact precomputed per-instance sunlight probe; mist samples illumination along the ray. Grass contact shading and transmission are approximations, not true self-shadowing or GI; the original art geometry is unchanged.

The V3 original inner enclosure and water material are described above. The validated procedural terrain and vegetation are unchanged.

## Lore and artistic decisions (early volume 7, no later additions)
- [7.06](https://wanderinginn.com/2020/02/12/7-06/): gentle air movement, shaded entry, soft grass and little flowers.
- [7.07](https://wanderinginn.com/2020/02/16/7-07/): lush meadow, tall grass and wheat; shaded mushroom area includes exposed loam; wet mist moves from jungle toward the hill and avoids the fungus region; yellow grass in the dry region; solemn stillness at the summit.
- [7.17 S](https://wanderinginn.com/2020/04/12/7-17-s/): taller dry, yellowed grass under the acacia.
- The wind amplitudes, colours, densities, exact distances and fog ellipsoids are artistic choices rather than stated measurements. No Sage's Grass or later plant additions.

## Open-source approaches evaluated
The lab is original code using the existing Three.js dependency, rather than adding a second vegetation engine. References for further comparison:
- [Al-ro — Instancing grass](https://al-ro.github.io/projects/grass/): large instanced quad field, animated vertex shader, textured cutout. Useful architecture reference; verify licensing before copying any source/texture.
- [Cortiz stylized-components](https://github.com/cortiz2894/stylized-components): MIT grass shaders and stylized visual systems; React/Next demo is more infrastructure than needed for a portal. Retain attribution if adapted.
- [three-stylized](https://github.com/Steve245270533/three-stylized): MIT deterministic meadow renderer, supports caller-provided geometry.
- [boona13 grass/water shaders](https://github.com/boona13/threejs-grass-water-shaders): MIT, drop-in grass/water classes and GLSL3. Good alternative if we need a library rather than our custom scatter.
- [vegetation](https://github.com/yomotsu/vegetation): generated plants with five LODs, more relevant for reconstruction of the jungle and rocks than grass-only. Check its license before reuse.

## Next step
Pick the look from the door and move the quality slider to Mobile/XR. After the decision, integrate only that variant into the main AR application, replace the tree/flowers/forest with Arthur's Open Brush assets, and measure GPU/CPU frame time on the actual mobile browser/Pico. The temporary full model is still ~394k static triangles; use the existing optimized runtime assets for the final integration if geometry/placement match.

## Advanced research and WebGL adaptation

- [GDC: Procedural Grass in Ghost of Tsushima](https://gdcvault.com/play/1027033/) — smoothly mixed grass types, clump-scale variation, blades with distance-based geometry LOD, GPU procedural placement. Adapted here with seeded low-discrepancy CPU placement, world-space growth noise and compact instances. Console compute/indirect rendering is not directly available in WebGL2.
- [PlayStation: Ghost of Tsushima's world and wind](https://blog.playstation.com/2021/01/12/how-stunning-visual-effects-bring-ghost-of-tsushima-to-life/) — coherent wind at different spatial scales rather than independent blade flapping.
- [AMD GPUOpen: Procedural Grass Rendering](https://gpuopen.com/learn/mesh_shaders/mesh_shaders-procedural_grass_rendering/) — distance-based density and geometry LOD, sparse work, mesh shader approach; useful for a native renderer or as WebGPU research, not a drop-in WebGL implementation.
- Compare opaque geometrical blades against alpha-cutout cards by GPU timer queries rather than triangle counts alone: fragment overdraw, texture coverage, MSAA, pixel area and shader complexity may dominate. For the AR portal, stable camera-independent LOD is especially appropriate: the eye stays near the door, so there is no need to rebuild/relocate the scatter every frame.
- Further work: refine static occlusion using the portal's limited viewing envelope (without removing vegetation visible via lateral parallax); use fog/shadow spatial tiles if GPU time becomes limiting; test compact one-triangle geometry vs cutout cards at far distance; only then evaluate WebGPU compute/indirect or Unity native GPU instancing if target supports it.

V1 is backed up in `experiments/grass-lab-v1`; its previous benchmark is preserved there. V2 screenshots and benchmark are in `previews/v2`.


## Measured desktop comparison V2 (18 December 2026)

Final smoke test passed, including all styles and two camera configurations: no JS or shader errors. Headless Chrome on the Framework, 1280 × 800 window, V2 dappled daylight, 120% density, 65% mist, flowers visible. All styles reached approximately 59.5–60 FPS (display cadence ceiling); GPU timer-query medians sampled for 2.2 seconds. Triangle counts include the original static meshes. Instance counts are totals across the garden, triangles are camera-visible submitted geometry.

| Variant | Balanced, entrance (instances / tris / GPU ms) | Mobile, portal (instances / tris / GPU ms) |
| --- | ---: | ---: |
| No grass | 0 / 394,836 / 1.59 | 0 / 394,836 / 1.11 |
| Field blend | 244,216 / 1,661,235 / 3.60 | 114,775 / 928,359 / 1.81 |
| Wild meadow | 565,595 / 2,136,770 / 3.68 | 265,803 / 1,112,814 / 1.81 |
| Brush tufts | 104,477 / 887,308 / 4.12 | 49,084 / 589,804 / 1.63 |
| Painted ribbons | 188,495 / 1,863,648 / 3.17 | 88,594 / 982,578 / 1.70 |

Even though cards render fewer triangles, their alpha overdraw across a large viewport can cost more than opaque blades. The preferred blend is an artistic choice, not a claim that it is always the fastest. The scene uses ~6.8 MiB compact grass instance attributes for the default blend; other geometry, textures, static lightmap and CPU generation data are additional. Actual iOS/Pico AR performance, thermal limits, headset stereo and camera compositing have not been tested.

### Density stress test

High quality, 240% density, Field blend: 854,464 instances (~23.6 MiB instance attributes), 4,827,522 rendered triangles in wide entrance view and 4,374,162 through the portal; settled browser cadence ~59.6 and ~59.7 FPS, respectively. No GPU timer query was collected for this run, so these capped FPS figures do not establish GPU headroom or sustainable VR/mobile performance. See `previews/v2/density-stress.json`.


## Final V3 smoke and benchmark

Chrome headless, Framework PC, 1280 × 800 window, V3 default hill lighting, 4° spread, ambient bounce 155%, fog 65%, density 120%. All styles rendered at ~59.5–60 FPS in the short test. No JS or shader errors; orientation slider, shadow regeneration, all views, persistence and exact identical default grass instance count (244,216) verified. Median GPU time: V3 hybrid 5.13 ms wide entrance (V2 3.60 ms), 1.94 ms through portal with Mobile preset (V2 1.81 ms). V3 bare terrain 2.21 / 1.27 ms. Fine 5.08 / 1.50 ms; cards 6.03 / 1.71 ms; painted 4.18 / 1.41 ms. See previews/v3/benchmark.json and smoke-final.json. Not an actual mobile or XR benchmark; test target devices before shipping.

## V4 — Pico Open Brush integration (20 December 2026)

- Four complete original .tilt backups in `assets/open-brush/pico-backups/2026-12-20/`; isolated, native editable sketch copies in `assets/open-brush/painted-2026-12-20/`. The user’s headset artwork, not a PC redraw, is the source. The large GLB transfer was interrupted; its retained partial file must not be used as a standard GLB. The required complete position, index, vertex color and UV accessors were recovered; normals for the additive highlighter were recomputed and matching brush-GUID textures sourced from the PC installation. See `generated/painted/native-source.json` for provenance and triangle counts.
- Native extracted assets: central crown (original trunk retained), painted ivy with six reference palette swatches, two flower variants, acacia, five grass strokes, red mushroom stem and cap, three glowing mushroom variants. Mrsha remains in the archived sketch and is outside this iteration.
- Derived props GLB removes only replaced placeholder geometry; original garden GLB and V3 assets remain intact. Seeded placement reuses 321 flower anchors and 81 mushroom anchors. 63 opaque and 18 glowing mushrooms; 37 experimental ivy patches. Flowers have rooted wind deformation. Glowing strokes mimic additive highlighter; they do not cast physical light. Open Brush materials are adapted to Three.js, not identical headset shaders.
- Default remains the approved Field blend (3 + 4), medium breeze, hill sun preset azimuth 1°, tilt 35°, spread 10°, ambient 2.9, beam 0.5. Existing locally stored controls may override initial defaults. Optional Open Brush bristles uses a four-view alpha atlas baked from the actual grass stroke geometry and the existing procedural instancing, wind and biome blending. Toggle Use painted Open Brush assets to compare with the original models.
- Regenerate derived assets from the repo root with `python tools/asset-pipeline/extract-native-painted-assets.py`, `python tools/asset-pipeline/prepare-painted-props.py`, and `python tools/asset-pipeline/bake-native-grass-atlas.py`. V3 source snapshot: `experiments/grass-lab-v3-2026-12-20`.
- Smoke test: `python experiments/grass-lab/smoke-v4.py`. Headless Chrome desktop test passed without JS/WebGL errors; default 244,216 instances / 1,343,135 grass triangles; alternate brush 104,477 / 523,704. This is not a mobile or Pico performance certification. Captures in `previews/v4`.

## V5 — Art direction refinements (20 December 2026)

- Approved hybrid procedural grass retained exactly (244,216 instances at Balanced/120%, medium breeze); experimental brush remains selectable but is not the default.
- Acacia now sits on the actual dry plane (+0.439 m at its anchor, compared with the former origin -4.55 m), accounting for the authored mesh bounds. Its broad-facing orientation is aligned to the portal at (-59.5, 0) in XZ.
- The three glowing mushroom silhouettes have separate local facing vectors derived from their native horizontal principal axes. Each is rotated toward the doorway, not billboarded toward a moving camera. Each opaque cap inherits its original anchor's COLOR_0 RGB (orange, green, purple, three red shades), recorded in placements.json and regenerated by prepare-painted-props.py.
- Red painted flowers enlarged 1.65x in height and 1.95x in width relative to the V4 per-anchor scale; white flowers unchanged. Both still use the same rooted wind animation.
- Replaced regular ivy ring with 12 seeded irregular colonies, 237 repeated branch/leaf modules at varied elevations along the real curved dome. Placement uses wall raycasts and a tangent frame; the doorway and mushroom region remain clear. New Climbing ivy camera view.
- V4 code and placement snapshot in experiments/grass-lab-v4-2026-12-20. Original garden and source Pico artworks have not been edited.
- Smoke test: python experiments/grass-lab/smoke-v5.py. Captures in previews/v5. Desktop Chrome only; mobile/XR timings need separate profiling.

## V6 — Coherent grass lighting and bioluminescence (20 December 2026)

- The custom grass shader previously used a much brighter independent ambient multiplier. It now takes linear diffuse irradiance (hemisphere sky and ground colors, intensity / PI) and direct solar diffuse from the same Three.js lights as MeshStandardMaterial on the terrain, applies the same enclosure shade and aperture/occlusion mask, and preserves two-sided leaf response and root AO. Tip pigment contrast is softened in shadow. No changes to the approved grass scatter, geometry, density, breeze, terrain texture or sunlight preset. Water and fog retain previous baseline illumination.
- Each of the 18 authored luminous mushrooms supplies its own hue from native brush vertex colors, cap-centred emitter location, and size-dependent local soft falloff. The static RGB volume is baked once into an 80 x 80 x 16 grid packed as a 320 x 320 RGBA8 atlas (400 KiB). Two filtered texture reads inside its bounds illuminate ground, blades, opaque props, and nearby enclosure/water. This is a soft, unshadowed irradiance approximation, not dynamic point lights, ray-traced GI, or physical occlusion. Mushroom sector remains free of added fog.
- Mushroom light slider 0-250% (100% default), independent of visual emission; disabling painted mushrooms or painted assets also disables their illumination. Original larger forest unchanged awaiting Arthur's Open Brush work. All original files and V5 snapshot (`experiments/grass-lab-v5-2026-12-20`) preserved.
- Desktop smoke-v6.py covered six camera views, 0/100/200% local light, checkbox toggle and ambient 60/290%, zero browser or shader errors; default 244216 tufts / 1343135 grass triangles unchanged. Frozen equal-view 0->100% screenshots show 44,329 pixels in the sampled viewport region brightened by >12 average RGB levels (median +32.3 among those pixels). This verifies a visible environment response, not a physical photometric measurement. Short desktop browser test reported ~48 FPS at end (V5 ~60 in a separate run; not a controlled GPU benchmark). Actual mobile/XR profiling remains necessary. Captures: previews/v6.

## V7 — Independent flower comparison and GPU measurement (21 December 2026)

- Meadow flowers selector (Open Brush / Original low-poly / No flowers) changes just the flower layer in place, without rebuilding the grass or affecting mushroom lighting, other painted assets, or camera. No flowers enter the static sun bake in any of these modes. Original flowers retain original geometry/color/scale; consequently many are hidden by the current taller grass. Open Brush remains default.
- Compare flower performance button runs six short fixed-camera samples (two per mode in reversed order, wind/fog paused, shader warmup) and restores prior flower, pause, orbit and disabled-control states. Displays submitted scene triangles/draws and GPU timer-query results where available; CPU submission fallback is not GPU time. Live selector displays per-layer submitted geometry budget. Full V6 changed-source backup: experiments/grass-lab-v6-2026-12-21.
- Asset inventory: grass 1,343,135 total triangles; painted flowers 291,934 / 7 batches vs original 3,852 / 1 (75.8x fewer triangles); remaining static props 273,468; ivy 137,460; classic mushrooms 33,894, glowing mushrooms 46,328; acacia 14,028; central crown 10,164. Grass submitted entrance triangles lower than total due culling.
- Smoke and benchmark passed on AMD Radeon 890M (ANGLE D3D11), 1280x800 window, Balanced/120%, unchanged hill preset. Entrance GPU averages of two short median timer samples: painted 16.69 ms, original 14.34 ms, none 15.88 ms. Flower close-up: 19.70 / 17.61 / 16.67 ms respectively. With original flowers, entrance grass on/off 14.65 / 4.32 ms, 1,856,453 / 590,054 rendered tris, 113 / 21 draws. No JS or shader errors. Short runs have considerable variance (e.g. entrance no flowers slower than low-poly), not a precise isolated cost decomposition, not mobile/XR timings. Captures/data: previews/v7/benchmark.json, smoke-v7.py. Re-run in foreground for current conditions.
- Recommendation: retain authentic paint artwork for nearby instances, use simplified geometry or alpha cards for distant flowers, or a low-poly stylized rebuild matched to painted flower silhouette/scale. Do not sacrifice existing grass art without visual A/B. No change to source models or other artistic decisions.

## 21 December evening - native Pico artwork

Full 7,157,964-byte GLB pulled from the headset with SHA-256 verified. Replaced the temporary geometry for the blue flower, four forest variants, acacia detail and recoloured central tree with native brush triangles and textures. The unchanged meshes, grass, illumination, original flower comparison and existing placement controls are preserved. Source and per-asset counts: generated/painted/evening-source.json. Reproducible extraction: tools/asset-pipeline/extract-evening-native.py. Native exports preserve geometry but browser material rendering approximates Open Brush shading.
