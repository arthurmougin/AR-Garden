# Portal render R&D (isolated WebXR lab)

URL: https://arthurmougin.github.io/AR-Garden/portal-25d/

A new standalone WebXR experiment for the fixed, walk-up-to-a-door viewing volume. No splats, no original garden meshes at runtime. The 157k implementation remains unchanged.

## Comparison

| mode | approach | calls open | submitted triangles |
| --- | --- | ---: | ---: |
| panorama | 180-degree high resolution static panorama with UV wind mask | 6 | 5874 |
| depth | central RGB-D proxy, continuous near ground, panorama fallback | 9 | 30505 |
| shells | six depth-owned spherical layers plus fallback | 12 | 14994 |
| cards | depth-mapped near/ground plus two sets of fitted planar atlas impostors | 10 | 28100 |
| multiview | RGB-D proxy with left/centre/right source views and view-dependent texture blending | 9 | 30505 |
| door | animated door alone | 4 when open | 4352 when open |
| empty | tracking/composition baseline | 0 | 0 |

Measured in Windows Chromium headless flat mode with 360x800 CSS pixels, DPR=3 (1080x2400 rendering), door open, Mrsha disabled. All modes ~60 fps (display-limited); not a physical mobile AR benchmark. No page errors or legacy asset requests. Normal door: 7440 triangles, six batches, four baked KTX2 textures; original source 34 primitives including rear knob. Aperture mask aligned to actual front frame z=0.06059m, width ~0.90m.

## Use

Select a mode in the lab or append ?mode=depth&detail=1. Compare empty, closed and open door, then different garden modes **within the same XR session**. No MSAA or resolution reduction; request XR native framebuffer scale when supported. Actual buffer dimensions, draw calls, CPU and p95 frame time are displayed. GPU timer optional, depending on browser support. Use Mrsha toggle only after the baseline. Wind uses masked UV modulation; local light is a minimal experimental approximation, not a frame-accurate bake.

Reference images: captured from authored Garden Lab without Mrsha, same light/geometry/materials. Full central panorama is 4096x4096 KTX2. Layers use depth ownership, not black background segmentation. 3-view blend is intentionally lightweight, not an exact reproduction of a research method. Geometry and image projection can introduce visible disocclusions at large viewpoint translations; the portal is intended for bounded viewer movement. Real AR performance, thermal behavior, hit-test placement and physical stencil alignment need device validation.

## Reproduce

npm ci
python tools/build-portal-25d.py
node tools/smoke-portal-25d.mjs

Bake source assets with tools/bake-portal-25d.mjs, tools/bake-portal-extras.mjs, tools/bake-portal-depth.mjs, tools/build-portal-ownership.py, tools/compress-portal-textures.py and tools/bake-portal-door.py. The capture scripts require the original Garden Lab, Playwright and local assets; compression uses KTX-Software. Offline intermediate files are ignored. Published build uses committed compressed assets and no local training.

Research inspirations: Stereo Magnification / multiplane images; Broxton et al., Immersive Light Field Video with a Layered Mesh Representation; MatryODShka, multispherical images; Decoret et al., Billboard Clouds for Extreme Model Simplification; Buehler et al., Unstructured Lumigraph Rendering. This lab implements deliberately simpler, testable analogues, rather than the full research algorithms.

Publishing: the experiment/portal-25d branch triggers an isolated workflow that edits only portal-25d/ on gh-pages. It requests a Pages rebuild via GitHub API.
