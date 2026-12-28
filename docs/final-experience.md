# Final Garden release

Public acceptance URL: https://arthurmougin.github.io/AR-Garden/final/ (after CI publishes).
Add ?debug=1 for portrait rendering statistics and screen-only light simulations.
The previous /experience/ and R&D lab URLs remain unchanged.

## Runtime
- Uses the approved 5120-pixel baked hybrid garden from experiment/portal-hybrid-final (f25895a9).
- 3D terrain and flower relief, painted dome, grass and cutouts retain depth; no source garden GLB, Gaussian splat, training data or alternate models loaded.
- Door is batched (6 material/geometry calls) and preserves original hinge, front/rear knobs and magic appearance/open animation.
- Single shared garden and six authored Mrsha frames. Finale writing: 10.9 seconds of original timed strokes, 3-second hold.
- Aperture bottom raised 0.06 m, approved entrance adjusted 0.5 m from original training placement.
- Native device pixel ratio, no expensive MSAA, 2 compressed texture workers. The flat interior view preserves useful horizontal FOV in portrait and limits rotation to the captured hemisphere; XR uses native projection.
- XR light-estimation is optional: smoothly filtered RGB, primary direction, spherical harmonics. The door is Lambert-lit; localized near-entrance light on the first 3.2 m of baked garden; far environment is unchanged. Mrsha's light crossfades locally by pose (radius 5 m). No per-frame reflection cubemap; fallback lighting for incompatible devices. Screen demo lighting is not an XR measurement.

## Build and verification
Run npm ci, then python tools/build-final-experience.py. It reconstructs the approved KTX2 from hashed parts, type-checks, and copies only the runtime allowlist. Rejects LFS pointer contents and builds over 15 MiB. Output: .release-work/final.
Optional Python Playwright: python tools/smoke-final-experience.py. FINAL_URL can target a deployed HTTPS directory. Local smoke verifies prologue, appearance, opening, traversal, lighting simulations, pose loop, and return. A physical phone is required to validate tracking, actual XR illumination, threshold alignment and GPU performance.
Workflow publishes just final/ on gh-pages; it does not overwrite existing experience or labs.

## Storage
The finalized payload is small ordinary Git objects already deduplicated by content where possible. No Git LFS filters or pointers were found in the repository's fetched refs (including gh-pages) at release preparation, and the final build explicitly rejects LFS pointers. Do not upload training renders, experimental artifacts, original source meshes or splat sets to this release path. Old experiment branches and their public URLs are retained; deleting them does not automatically purge historical Git LFS objects. Remote account billing details require account-level permission, not the repository permission available here.


## Frame-pacing revision
Native framebuffer scaling, 5K textures, aperture and scene geometry unchanged.
The entrance directional light is evaluated at vertices and interpolated; the
exact local Mrsha light falloff is skipped outside each 5 m influence sphere.
The door reveal skips its fragment noise after materialization. All six poses
and hidden lettering indices are uploaded on the loading screen; compatible
opaque RGBA marker primitives are batched, and the 17 handwriting strokes are
merged in original manifest order into one index buffer with timed drawRange.
Sampling of optional real light estimates is now 5 Hz with smoothed updates.

URL flags apply to immersive AR (not flat screen):
- profile=full (default): Mrsha and optional real lighting.
- profile=no-estimation: Mrsha, fallback room lighting, does NOT request XR light-estimation.
- profile=no-avatar: real lighting, no Mrsha or her local light.
- profile=baseline: same garden and native pixels, no avatar or XR light-estimation.

Add debug=1 for one-second frame-time windows (median-relative late count,
p95, worst frame, and CPU submission/update time) plus actual light mode and
draw call count. Debug is off by default, no telemetry or network sampling.
These profiles isolate real-device costs; desktop measurements do not certify
physical AR frame pacing. At 30 Hz, steady intervals should be around 33.3 ms.


## Frame pacing and overdraw diagnosis
- Default render order is now front-to-back for opaque near surfaces, with the
  actual door depth before the garden. The backdrop and dome fill remaining
  pixels last. Stencil, projection, geometry and native resolution are unchanged.
  The legacy order is available via order=legacy.
- Reuse the grass mask texture result and normalized panorama direction; skip
  wind trigonometry where the mask is zero. No texture downscaling.
- diagnostic=1 exposes scene, order and wind switches inside one immersive
  session after placement/opening: garden+door, door only, camera only. This
  isolates rendering load without restarting tracking. Starts in garden mode.
  Use profile=no-estimation to avoid requesting light estimation.
- gpu=1 opts into sparse asynchronous timer queries, when supported. No GPU
  queries run by default. Display XR callback timestamps and wall-clock
  intervals separately, plus p50/p95 worst, CPU, and measured GPU p50/p95.
- The front-to-back desktop A/B at 1080x2400 reduced sampled median GPU
  draw time from 2.80 to 1.42 ms. The reduced-motion, fixed camera image
  differed by <0.004 RGB intensity levels on average over the scene crop.
  These are desktop measurements, not S22 GPU timings.
- First direct connected S22 sampling while running no-estimation found Android
  thermal status 3, so avoid interpreting its hot-session FPS as cold-device
  capacity. Repeat at a lower thermal status and use in-session controls.
