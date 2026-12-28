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
- XR light-estimation is optional: smoothly filtered RGB, primary direction, spherical harmonics. The door is Lambert-lit; localized projected entrance light on the first 4.2 m of the terrain and grass; far environment is unchanged. Mrsha's light crossfades locally by pose (radius 5 m). No per-frame reflection cubemap; fallback lighting for incompatible devices. Screen demo lighting is not an XR measurement.

## Build and verification
Run npm ci, then python tools/build-final-experience.py. It reconstructs the approved KTX2 from hashed parts, type-checks, and copies only the runtime allowlist. Rejects LFS pointer contents and builds over 15 MiB. Output: .release-work/final.
Optional Python Playwright: python tools/smoke-final-experience.py. FINAL_URL can target a deployed HTTPS directory. Local smoke verifies prologue, appearance, opening, traversal, lighting simulations, pose loop, and return. A physical phone is required to validate tracking, actual XR illumination, threshold alignment and GPU performance.
Workflow publishes just final/ on gh-pages; it does not overwrite existing experience or labs.

## Storage
The finalized payload is small ordinary Git objects already deduplicated by content where possible. No Git LFS filters or pointers were found in the repository's fetched refs (including gh-pages) at release preparation, and the final build explicitly rejects LFS pointers. Do not upload training renders, experimental artifacts, original source meshes or splat sets to this release path. Old experiment branches and their public URLs are retained; deleting them does not automatically purge historical Git LFS objects. Remote account billing details require account-level permission, not the repository permission available here.


## Frame-pacing revision
Native framebuffer scaling, 5K textures, aperture and scene geometry unchanged.
The exact local Mrsha light falloff is skipped outside each 5 m influence sphere.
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

## Projected door footprint and adaptive estimation
- Keep the dome, distant baked garden, flowers, props and Mrsha's light unchanged.
  Project the actual rectangular door aperture onto only the terrain and grass
  in garden coordinates. The pixel shader resolves the soft edges even on large
  sparse floor triangles. The opening controls brightness and the cast ends
  within 4.2 m. The color and power follow the live room measurement, and the
  direction uses a bounded projection so an ambient room still casts a readable
  patch. Fallback room lighting also casts the same style of patch. This is a
  cheap artistic approximation, not reconstruction of real light positions.
- No new draw calls, textures, geometry, target resizing or global exposure.
  The extra calculations are limited to the near entrance of the garden.
- The production XR callback runs a no-allocation pacing detector based on
  performance.now(), independently of debug logging. It learns a stable cadence
  (or uses XRSession.frameRate where available). Two consecutive poor 2-second
  windows reduce room-light JS sampling from 5 Hz to 1 Hz; three healthy windows
  restore 5 Hz. The debug cadence is also measured against the wall clock.
- diagnostic=1 now exposes Light sampling (adaptive/5 Hz/1 Hz) and Door spill
  (on/off). Flags light=live, light=slow, spill=off override defaults.
  The detector measures callback pacing, not GPU temperature or compositor
  presentation. A WebXR session that requested the light-estimation feature may
  still incur native light-estimation cost even at a lower JS sampling rate.
  profile=no-estimation is the comparison that actually omits the feature.

- Grass chroma revision: the existing grass mask blends between a lightly tinted
  multiplicative leaf response and the original path response. Illumination
  retains the green pigment rather than adding neutral white to dark leaves.
  The door aperture, far garden and draw calls remain unchanged.

## Flat experience, entry pacing and background preload
- The camera approaches the authored aperture and stops 6.5 cm on its room
  side (10 cm farther back). FOV changes are eased, and the reference look
  quaternion is interpolated while preserving touch and sensor offsets.
  Exploration uses a shallow lateral arc (up to 25 cm) without crossing
  the portal. The stencil stays active; when all four viewport corners are
  covered by the aperture, the fully obscured room pass is skipped.
- Flat touch dragging and arrow keys work before the door opens, during the
  approach, and afterward. A drag cannot trigger a door tap. The setup menu
  offers explicit motion opt-in alongside sound, regardless of AR availability
  on a motion-capable device. Permission is requested in that gesture and does
  not depend on asset readiness. Motion can be toggled or recentered in flat
  mode; refusal or unsupported sensors leaves touch controls available.
  The first upward-looking pose is neutral for a reclining user; otherwise use
  gravity for pitch and relative heading for yaw. No sensor telemetry is sent.
- Start a single asset load immediately after the first menu paint. A thin
  bottom-edge progress bar indicates preparation across menus and prologue.
  Detailed status appears after the story if needed, with retry on failure.
  The prologue's text and attribution have fixed layout independent of
  the bottom button overlay. Skipping and replay do not duplicate downloads.
- XR door opening runs at 65% of the authored speed (about 3.54 seconds,
  compared with 2.3 seconds in flat). Both portal modes wait five seconds
  after the opening completes before showing Mrsha or emitting her light.
  The first five poses each hold for two seconds in both modes. The authored
  handwritten finale and its three-second final hold remain unchanged.
- Verification: node tools/test-flat-pose.mjs exercises relative orientation
  and gravity; python tools/smoke-flat-controls.py checks prefetch before
  consent, motion permission in a gesture, upright and reclined test poses,
  touch before opening, motion during approach, threshold orbit and stable
  prologue text. Physical Safari/Android sensor behaviour still needs testing.
- python tools/smoke-preload-slow.py simulates 450 kB/s download throughput and
  120 ms latency. It checks the visible bottom indicator throughout loading
  and requests each runtime asset just once.
- python tools/smoke-final-experience.py verifies five-second avatar delay,
  lighting, finale writing and loop, as well as return to the room.

## Continuous WebXR floor refinement
- A local-floor origin provides an initial estimate only. A reusable downward
  hit-test ray samples just ahead of the aimed wall/threshold, regardless of
  whether local-floor is available. The ray is refreshed only when its wall
  location moves (at most once per 600 ms), and sampled in JS at 5 Hz. Direct
  downward-looking floor hits are accepted during placement as well.
- Use the lowest plausible horizontal hit, require repeated consistent
  observations, and gradually correct the estimate in both directions.
  Larger corrections need more evidence; upward wall-ray corrections after
  confirmation require extra persistence to reduce tabletop false positives.
  Missing or transient hits do not erase the existing height.
- After placement, stop the viewer hit source and retain only a local floor
  ray at the door, not the current gaze. Only vertical position follows new
  evidence. Reference-space reset events invalidate stale rays and rebase the
  fixed doorway if the runtime supplies its transform. Resetting placement
  or ending XR releases the old source(s).
- In debug mode the XR HUD shows the floor estimate, correction target and
  confirmation state. No additional rendering, texture or estimation feature
  is requested. Native hit tests can still incur device-side cost.
- Floor height/placement/refinement are regression-tested with synthetic
  WebXR frames in node tools/test-ar-ground.mjs. A physical phone is still
  needed to validate ARCore's surface classification and performance.
- Flat pointer dragging now uses opposite X and Y directions; sensor
  orientation and keyboard arrows are unchanged.

## Minimal experience UI and credits
- Consent remains in setup; after it, sound is a single shared speaker toggle
  with a visible muted/unmuted icon, a stable accessible name and aria-pressed.
- The flat door always appears in front of the viewer, including after reset.
  No flat placement step, separate options menu or replay button. Tap the door
  or use Open door. Once opening begins, a reset icon becomes available.
- Both modes have a compact, icon-only toolbar with 48px touch targets,
  accessible names and focus states. Sound is at top right in both modes.
  Cameras switch using the AR/phone icons; flat controls include motion and
  recentering, AR controls include Move door and the contextual automatic-floor
  restore (only when manual height was adjusted). Unsupported features are
  omitted from the experience but remain explained in setup. Opening a portal
  clears the top instruction area so the view is unobstructed. Home is the
  first toolbar icon in both modes. Flat Home suspends rendering/motion,
  retaining the loaded assets and preferences. AR Home waits for the session
  end before returning to the title; ordinary AR exit still returns to flat.
- The title screen credits creator Arthur Mougin and links to a dedicated
  credits view (#credits). Credit pirateaba for the source story and Arthur
  for creative direction and the mostly hand-made VR artwork (Open Brush and
  Gravity Sketch); distinguish ChatGPT's implementation,
  rendering/optimization, testing and AI-assisted exploration.
- python tools/smoke-navigation.py checks the flat renderer and navigation
  across successful/refused mock XR sessions, persistent setup, shared mute,
  responsive 44px+ targets, reset, credits and vertical gesture handling.
  Physical AR requires device testing.

## Full flat-mode device orientation
- Apply yaw, pitch and roll. Upright devices preserve gravity as the pitch
  and roll reference; reclining devices use all three initial axes as neutral.
- Screen orientation correction changes display coordinates without rebasing
  the pose. Recenter uses a new neutral pose; turning off motion freezes the
  view. The camera orbit remains controlled by yaw/pitch only; roll changes
  orientation without moving the doorway or viewer position. Horizontal
  limits account for the rotated viewport's angular extent.
- Node pose tests and browser sensor-event regression cover upright/reclined
  roll, recentering, display-axis compensation, and the threshold. XR camera
  tracking remains native. Physical mobile sensor behavior still needs testing.

## Follow-up experience polish
- Flat motion is under the shared sound icon. Share is available from the
  title screen and both modes, using Web Share when available; if unavailable
  or refused, copy the stable public URL, with a readable link as final fallback.
- The AR floor reset icon represents a spirit level, not a download. User
  height adjustment is locked from door opening until Reset door. Native
  automatic ground refinement continues when enabled; manual overrides
  made before opening remain held. The lock is enforced in UI and scene API.
- Final viewing instructions remain visible for 5.5 seconds, then fade.
  Reset/exit cancels pending hint timers to prevent stale overlay changes.
