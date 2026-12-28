# AR-Garden
Fan-made AR experience created by Arthur Mougin, inspired by The Wandering Inn by pirateaba. [Credits and AI collaboration](https://arthurmougin.github.io/AR-Garden/final/#credits).

## 3D assets

The source models, Unity-editable GLBs, optimized WebXR assets, previews, and pipeline history are documented in [docs/asset-pipeline/README.md](docs/asset-pipeline/README.md).


## Door experience (first implementation)

The entry app now reuses the prologue and loads the **door, garden and sky separately**.
After the prologue:
- **Screen mode:** the door appears immediately in a virtual room. Tap/click the door (or the accessible *Open door* button) to swing it toward the viewer and see the garden through the opening.
- **WebXR immersive AR:** scan a wall; the app first attempts a downward hit-test from 10 cm in front of the wall to find the floor. If arbitrary world-space hit-tests are unsupported, aim briefly at the floor, then the wall. Confirm placement; tap the placed door to open it. A button is also provided when DOM overlay is supported.
- The garden remains a genuine 3D scene, rendered through a stencil mask shaped like the door opening. It is not a flat image.

### Updating the lab and 3D assets

Edit **`public/assets/experience.json`** rather than changing the interaction code. This points independently to the door, optimized garden and sky GLBs. It also specifies the location of the original garden entrance in model coordinates and the rotation mapping the garden toward the door. The current garden entrance is near `(-59.5, -1.809, 0)` metres, facing the model's positive X direction.

The door must keep its origin at the wall/floor junction, and the opening must be 0.90 m wide and 2.00 m high. The temporary unanimated Gravity Sketch export has a fixed `frame_` collection and moving `group_` collection; if future exports use a different node hierarchy, adapt **`makeDoor()` in `src/placement.ts`**, or supply a dedicated named leaf pivot.

The portal renderer lives in **`src/portal.ts`** and can be improved independently of the lab exports and placement logic. The viewport in the garden is limited to the doorway; it is not intended for free roaming.

### Local development

```sh
npm install
npm run dev
npm run build
```

**Validation:** TypeScript and Vite production build succeed. Visual browser testing and iPhone AR platform compatibility remain to be verified on device. Standard WebXR immersive AR requires a compatible runtime (e.g. HoloWeb or a supported App Clip viewer); ordinary iOS Safari does not provide immersive WebXR. The custom downward hit-test may be unsupported by some providers, so the floor-scan fallback remains essential.


### Flat-screen garden visit

Once the door opens in non-XR mode, the camera smoothly moves from the virtual room through the doorway over 2.8 seconds and switches from a stencil-masked portal to a full-screen first-person garden view. Drag with mouse/touch or use the arrow keys to rotate (yaw 360°, pitch limited to avoid flipping). Use **Back to the door** to restore the initial view and replay the animation. No movement or camera override is applied in immersive WebXR.

The current optimized GLB was originally authored for a restricted doorway viewing volume; some content outside that view may have been culled. Full 360° visual completeness and the Lab's atmosphere will require a dedicated full-garden export.


## Public demos

- [Garden / Grass Lab](https://arthurmougin.github.io/AR-Garden/)
- [AR door experience](https://arthurmougin.github.io/AR-Garden/experience/)
- [Door Material Lab](https://arthurmougin.github.io/AR-Garden/door-lab/)
- [Art Studio](https://arthurmougin.github.io/AR-Garden/studio/)

Build all four static demos with python tools/build-all-pages.py after npm ci; output is .git/full-release/AR-Garden/. Scanning local Downloads works only in the local development server. The published runtime assets and source are included here; raw headset backups and work-in-progress reference media remain local. The AR experience currently uses the optimized garden export rather than the full procedural Grass Lab composition.

### Door KTX2 (mobile and desktop)

The door is available in two interchangeable GLBs: public/assets/models/door/door-open-animated-ktx2.glb (GPU-compressed KTX2/Basis Universal) and door-open-animated.glb (JPEG/PNG fallback). src/createScene.ts chooses the KTX2 version when WebGL reports GPU texture compression and retries the legacy GLB if KTX2 fails to download or decode. public/basis/ contains the matching Three.js transcoder (JS and WASM), including for offline build output. Both preserve the OpenDoor animation. Rebuild assets on Windows with py -3.12 tools/door-lab/build-door-ktx2.py after updating door materials; it requires Khronos KTX-Software's 	oktx.exe and ktx2check.exe in C:/Program Files/KTX-Software/bin. Test with 
pm run build and python tools/build-all-pages.py. The KTX variant may be slightly bigger to transfer but aims to cut GPU texture memory on modern devices.

