# Intensive Gaussian Garden experiments — portrait first

## Night of 26 December 2026
Run in the existing isolated `experiment/gaussian-garden` worktree. No main / Pages change.

- Deadline 09:00 Europe/Paris local time. No concurrent GPU training. Temporary Windows keep-awake request is released on exit. The supervisor stops only the process tree it launched; low available RAM (4.5 GiB) and disk (18 GiB) are safety stops, not quality limits.
- A 768 × 1536 portrait dataset of 398 views: aperture-facing calibrated views, doorway camera rotations, plus supplementary interior viewpoints for geometry coverage. Five separately held-out views. Sky/dome/timber/ivy excluded; Mrsha and local character light excluded. RGBA transparent backgrounds. Existing static sun, mist and mushroom lighting remain in the garden.
- Initial seed: 299,930 geometry/grass samples (deterministic). Higher density ceilings are not guaranteed output counts.
- Sequential independent Brush runs: no-envelope 350k / 10k steps / 1024 px; 800k / 20k steps / 1536 px; 1.5M / 60k steps / 1536 px. Lower growth threshold and higher growth fraction than old 70k checkpoint. Every 500 steps, save trained PLY; eval every 2k steps. If time remains after those, full-scene 450k and 1M comparisons (recapture when time allows).
- The local Lab now has separate envelope-free + baked dome/ivy modes, with or without authored Mrsha. Mark files trained without the envelope explicitly before loading. LOD / active-splat budget for the denser assets needs device validation. The local latest envelope-free PLY is only copied from a valid completed checkpoint at the end of a stage; other checkpoints stay under the session directory.
- Capture data, checkpoints and logs remain local under `.gaussian-work/intensive-*/`. Monitor `.gaussian-work/intensive-status.json` and the session's `variants.json`. To stop manually, create `.gaussian-work/intensive-stop`. No file should be published without checking image quality, true rendered density, time, mobile FPS, and compressed deliverable size.

## Dynamic lighting research and practical route
**Baseline:** Spark's Dyno world modifier can recolor splats at their world positions on the GPU. The previous lab uses a finite local falloff and six authored pose weights. This provides a convincing glow in principle, but it does not reconstruct material albedo, surface normal, visibility or physical bounce. Do not equate it with physically based relighting.

**Recommended next prototype — known geometry + light transfer.** Our scene originates from a 3D model, so we can obtain surface normals, materials and light visibility from the original mesh instead of solving an inverse-rendering problem from images alone. Keep the static Gaussian cloud fixed. Bake a low-resolution normal/material transfer field or per-splat attributes from the proxy geometry, plus a visibility/irradiance field for each *authored* Mrsha light anchor. Use a world-space texture or stable per-splat attribute lookup (validate against LOD remapping). Sample the two active fields in Spark Dyno and crossfade their linear RGB light contributions; render Mrsha itself with exact authored geometry. Fixed Gaussian positions/opacity prevent the flicker associated with blending independent trained clouds. Use the same basis for any entrance light controlled by XR light estimation, if needed, rather than relighting the whole dome each frame.
 
Two implementation candidates:
1. Cheap mobile baseline: a small local light-volume atlas with RGB indirect contribution, normal/visibility approximation and trilinear sampling. Use bounds around the route, 1–2 samples per splat, and avoid dynamic shadow rays on mobile. Compare against original mesh light response.
2. Higher-fidelity supervised alternative: render synthetic reference images with a neutral baseline and each of the six light states. Freeze geometry, then fit only additive per-splat color coefficients/deltas against those reference images; compare held-out views and the local volume baseline. Requires a training extension, not a feature currently implemented in Brush. Store quantized deltas, not six duplicate full PLYs.

**Research:** 
- Spark Dyno shader injection points and GLSL generation: https://sparkjs.dev/docs/dyno-overview/
- Spark Splat Editing describes simple spatial color edits suitable for approximate point lights: https://github.com/sparkjsdev/spark/blob/main/docs/docs/splat-editing.md
- Relightable 3D Gaussians (Gao et al., ECCV 2024) associates normals, BRDF and incident lighting with splats, with visibility precomputation using ray tracing: https://arxiv.org/abs/2311.16043
- GS-IR (Liang et al., CVPR 2024) models occlusion and indirect light using an offline baking mechanism and material/light decomposition: https://openaccess.thecvf.com/content/CVPR2024/papers/Liang_GS-IR_3D_Gaussian_Splatting_for_Inverse_Rendering_CVPR_2024_paper.pdf
- PRTGS (2024) precomputes splat radiance transfer for low-frequency environment lighting, soft shadows and interreflection: https://arxiv.org/abs/2408.03538 . Its reported desktop frame rates do not establish phone performance.

**Validation before adoption:** original mesh reference vs splat + baked dome, portrait first; unchanged authored strokes; locally believable bounce/occlusion around each pose; no light in static-only mode; correct depth compositing; stable frame time and VRAM while rotating in doorway; compressed SPZ / other supported format delivered only after visual comparisons. User's S22 baseline measured 30 FPS original, 50 FPS baked envelope + mesh, 60–80 FPS low-density splats. Target at least 50–60 FPS when possible, prioritize visual acceptability, and keep original/baked fallback.

## Delivered comparison
All three envelope-free variants achieved their exact count: 350k/10,000 steps, 800k/20,000, 1.5M/37,000 (hard cutoff at 09:00). The full-scene variants were not run before deadline. The SPZ v2 conversions preserved point counts and SH degree 3; source PLYs remain local. The mobile benchmark opens 350k with baked dome, full density, fixed pixel ratio. Other variants are loaded one at a time; original and baked-dome mesh references remain available. Optional LOD and adaptive quality are disabled initially for an apples-to-apples benchmark. Desktop mobile-sized WebGL checks are not S22 measurements.

## Native quality follow-up
All rendering modes now use the native display pixel ratio, with MSAA for the hybrid mesh scene, no adaptive downscaling or automatic splat budget reduction, full 3-sigma Gaussian support and extended-precision splat accumulation. The counter reports the actual drawing buffer dimensions. The six modes passed desktop mobile-emulation checks at DPR 3 (1080 × 1728 pixels on a 360 × 576 CSS-pixel viewport); real device FPS needs testing again. This changes rendering, not the trained checkpoints.
