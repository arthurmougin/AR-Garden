# Gaussian WebXR preview

The selected mobile garden is `garden-157k.spz` (156,789 splats), using the
fine doorway ground from the original 180k and the revised distant flowers.
The full app uses the original prologue, door placement, KTX2 door (with the
existing GLB fallback), stencil portal, screen exploration, XR tracking and
the six authored Mrsha frames / handwriting path. No original garden or sky
GLBs are downloaded in this profile. Native pixel ratio is retained and MSAA
is disabled. The original mesh experience remains the default in ordinary
builds.

The panorama is the lab's actual static envelope capture. Its shell is
deduplicated and inward-wound so it writes depth while avoiding occluding
the doorway when viewed from outside. This clips splats beyond the envelope.

## Build and publish

```sh
npm ci
python tools/build-gaussian-experience.py
```

Output: `.gaussian-work/build-experience-157/`. The full build script also
includes the preview when its asset directory is present. The isolated CI
workflow builds on pushes to `experiment/gaussian-garden` and publishes only
`experience-157/` to the existing `gh-pages` branch, preserving other demos.
If Pages branch publication is not triggered by the Actions token, the
workflow requests a Pages build explicitly. No changes to the Pages settings
or to the main experience deployment are required.

The preview supports `?perf=1` for the diagnostic frame rate and draw-call
overlay. WebXR requires HTTPS or a trusted localhost origin.

## Validation

The desktop smoke test exercises the real prologue, door opening, transition
to first person, native portrait resolution, actual 156,789 active splats,
depth-writing shell, and Mrsha restart. It proves that the mesh garden is not
loaded. Physical WebXR on the Android phone still requires a device test.
The avatar preserves the authored unlit colors and geometry; the Lab's
analytical atmospheric mist around Mrsha has not yet been ported.

Offline regeneration: run the existing quality-budget and ground
reconstruction tools, use `gaussian-export-experience.mjs` to capture the
envelope in the Gaussian lab, then `gaussian-inward-shell.py` to normalize
the depth shell.
