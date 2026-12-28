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
