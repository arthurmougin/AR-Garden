# AR-Garden 3D assets

This repository stores the garden and door geometry for a **Three.js / WebXR** "magic doorway" project. Units are **metres**, with **Y up**.

## Files to use

| Purpose | File | Notes |
| --- | --- | --- |
| **WebXR garden** | `public/assets/models/garden/garden-no-sky-gpu-instanced.glb` | Use in Three.js GLTFLoader; requires `EXT_mesh_gpu_instancing`. Does not include sky. |
| **WebXR sky** | `public/assets/models/garden/garden-sky-only.glb` | Independent simplified *inner* shell; 1,500 triangles. Hide or show separately. |
| **Door** | `public/assets/models/door/door-from-gravity-sketch.glb` | Gravity Sketch door converted to GLB, 31 meshes. |
| **Unity editing** | `assets/editing/garden-no-sky-editor.glb` | No GPU-instancing extension; designed for easy material assignments. |
| **Shared-mesh variant** | `assets/editing/garden-shared-meshes.glb` | Combined garden and sky, without the GPU-instancing extension. |

Runtime asset URLs in Vite are rooted at `/assets/models/`: for example `/assets/models/garden/garden-no-sky-gpu-instanced.glb`. The application currently does **not** load these automatically; this change only organizes assets.

Import the garden and sky with matching transforms `position=(0,0,0)`, `rotation=(0,0,0)`, `scale=(1,1,1)`. This allows the sky to be hidden while assigning materials in Unity.

## Sources, previews, and history

- `assets/source/`: source Gravity Sketch USDZ models and archived OBJ export ZIP. The original OBJ/MTL pair already used in the repo remains at `public/assets/` to avoid breaking existing paths.
- `assets/editing/`: artist-friendly GLBs. Edit materials here; don't rely on Unity export preserving instancing or custom WebXR effects.
- `assets/history/`: intermediate conversion and optimization outputs, kept for reference and comparison, **not** deployed with Vite.
- `docs/asset-pipeline/previews/`: visual before/after renders, rendered without the sky for easier comparison.
- `docs/asset-pipeline/reports/`: numerical geometry, occlusion and instancing reports.
- `tools/asset-pipeline/legacy/`: historical one-off scripts used during exploratory conversion and optimization. Many scripts have hardcoded paths to their *original* Downloads locations and are **not** a tested, relocatable production build pipeline.

## Geometry context

The garden was optimized for a restricted doorway viewing volume: approximate door at negative X on the outer rim of the garden, centred on Z=0, with camera height covering about 2 m and lateral movement ±0.45 m. The sky dome is a separate mesh. This assumption is relevant to occlusion decisions; do **not** use these optimized assets for unconstrained exploration without reviewing removed geometry.

Approximate historical measurements: door export 2.10 m tall × 1.10 m wide; garden sky radius ~60 m. The Unity material workflow is separate from WebXR runtime rendering. Lighting effects, Unity shaders, lightmaps, fog and animation will need their own WebXR-compatible implementation or export process.

## Loading in Three.js

```ts
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const [garden, sky, door] = await Promise.all([
  loader.loadAsync('/assets/models/garden/garden-no-sky-gpu-instanced.glb'),
  loader.loadAsync('/assets/models/garden/garden-sky-only.glb'),
  loader.loadAsync('/assets/models/door/door-from-gravity-sketch.glb'),
]);

scene.add(garden.scene, sky.scene, door.scene);
sky.scene.visible = false; // Toggle while editing or debugging.
// Door placement, wall alignment and relative offsets are project-specific.
```

**Source and processed files remain uncommitted** until intentionally staged/committed. Some historical binaries are large; assess Git LFS before pushing the archive to a remote repository.
