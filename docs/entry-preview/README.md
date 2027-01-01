# Entry / loading flow, V3

Start locally with `npm run dev -- --port 5192`, then open http://localhost:5192/.
Run `npm run build` for the production build. With Python Playwright installed, run `python tools/entry-smoke.py` against the dev server; screenshots are saved in this folder.

## Flow

1. Spoiler consent before the scene, skill title or narrative is visible; the spoiler-safe AR Garden heading is visible first. The warning covers chapter 7.07.
2. Sound is opt-in. WebXR availability is detected without requesting camera access.
3. Three short attributed notifications from [6.68](https://wanderinginn.com/2020/01/01/6-68/#:~:text=%5BSkill%20%E2%80%93%20Inn%3A%20Garden%20of%20Sanctuary%20obtained!%5D) emerge in sequence, with the original enclosing brackets, while the actual GLBs download and decode. The complete passage is linked on the original site. Download progress reflects actual bytes and known content lengths. Wake requires the assets, compiled room/door and completed/skipped story. Errors can be retried and replay reuses decoded assets.
4. Supported devices get **Wake up in AR** and **Wake up on screen**. The first requests the immersive AR session directly from the user gesture, before the wake animation. On success the DOM overlay eyelids open over the live AR passthrough over 4.8 seconds, with a dark-to-clear veil. CSS cannot refocus the native camera feed; camera autofocus belongs to the device. Without DOM overlay or with reduced motion, the animation is skipped. A declined/unavailable session leaves the user in the dream with a screen fallback.
5. The screen path opens the eyes onto a neutral 3D room and then displays a 0.90 x 2.00 m doorway outline. Move by pointing/tapping along the wall, then Place door. The imported GLB keeps its native dimensions: outer frame 1.10 x 2.10 m. Reposition is supported.
6. In AR, plane hit tests use the hit pose +Y normal to distinguish vertical walls from horizontal floor surfaces. The floor is established from local-floor if supported (refined by a sufficiently low horizontal hit) or a deliberate floor scan when unavailable. The gold hint anchors at that estimated floor height and faces the viewer, not at the eye-level hit. A 3D reticle also works without DOM overlay. Place door or XR select confirms a candidate. The original model is never edited.
7. Garden and sky stay loaded but detached from both placement scenes. Portal opening/rendering, anchors, wall extents, floor-wall corner checks and obstruction validation are separate, not implemented in this entry/placement pass. The current floor estimate and vertical hit are not a guarantee of surface suitability.

## Integration

- `src/createScene.ts` loads all three runtime GLBs. It compiles the virtual room and closed door; the garden's shaders will need warmup when the portal renderer is introduced.
- `src/placement.ts` contains the shared dimensions, marker, virtual room and AR hit-test/placement handling.
- `garden:assets-ready` is emitted when loaded. `garden:preview-ready` follows screen awakening.
- `garden:ar-ready` includes renderer, transparent XR scene, camera, session, assets, placement helper. `garden:ar-ended` returns to the virtual room.
- `garden:placement-state` includes mode and state; `garden:door-placed` includes mode, door group, world transform and opening dimensions. The portal code can listen for this event.
- A secure origin / supported XR device are required to test the physical camera and tracking. Automated tests cover screen placement, synthetic wall poses, permission refusal and fallback; they do not prove physical tracking.
- Grass Lab is untouched. V1 entry sources and tests were backed up under `.git/entry-v2-backup-20261222`.

## V3 visual refinement

- Spoiler-safe title, warning, actions and attribution reveal progressively. Setup shows the skill title only after consent. Short viewports scroll naturally.
- The dream notifications appear one by one over 8.4 seconds, with skip available. Reduced motion removes visual animation, while retaining the readable sequence.
- A soft elliptical aperture opens, briefly closes and opens fully in 4.8 seconds; the virtual room gradually comes into focus. The sides of the opening meet and its centre opens first.
- Run python tools/entry-v3-visual.py for mobile, compact viewport and reduced-motion checks.
