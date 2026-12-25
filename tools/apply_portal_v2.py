from pathlib import Path
r=Path(__file__).resolve().parents[1]
src=r/'src'
p=src/'placement.ts';s=p.read_text(encoding='utf-8')
a=s.index('function makeDoor(asset: THREE.Group) {')
b=s.index('\nfunction wallTexture()',a)
s=s[:a]+'''function makeDoor(asset: THREE.Group, animations: THREE.AnimationClip[] = []) {
  const root = new THREE.Group();
  const model = asset.clone(true);
  // Gravity Sketch export uses Z for door width, negative X for its front.
  // This adapter rotates the authored scene, without modifying its animated pivots.
  model.rotation.y = Math.PI / 2;
  model.position.z = .033;
  const materials = new Map<THREE.Material,THREE.Material>();
  model.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const clone = (m: THREE.Material) => {
      if (!materials.has(m)) {
        const c = m.clone();
        if (c instanceof THREE.MeshStandardMaterial) {
          c.metalness = Math.min(c.metalness,.12);
          c.roughness = Math.max(c.roughness,.6);
        }
        materials.set(m,c);
      }
      return materials.get(m)!;
    };
    o.material = Array.isArray(o.material)?o.material.map(clone):clone(o.material);
  });
  // OpenDoor animates both the knob and the hinge in the imported GLB.
  // No procedural leaf grouping: it would fight the authored animation.
  root.userData.openClip = THREE.AnimationClip.findByName(animations,'OpenDoor');
  root.add(model);
  root.visible = false;
  return root;
}
''' + s[b:]
s=s.replace('export function makePlacementRoom(asset: THREE.Group, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {','export function makePlacementRoom(asset: THREE.Group, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, animations: THREE.AnimationClip[] = []) {')
s=s.replace('const hint = makeDoorHint(), door = makeDoor(asset);','const hint = makeDoorHint(), door = makeDoor(asset,animations);')
s=s.replace('export function makeARPlacement(asset: THREE.Group, scene: THREE.Scene) {','export function makeARPlacement(asset: THREE.Group, scene: THREE.Scene, animations: THREE.AnimationClip[] = []) {')
s=s.replace('const hint=makeDoorHint(),door=makeDoor(asset);','const hint=makeDoorHint(),door=makeDoor(asset,animations);')
p.write_text(s,encoding='utf-8')
p=src/'createScene.ts';s=p.read_text(encoding='utf-8')
s=s.replace('import { getExperienceManifest } from "./assetManifest";','import { getExperienceManifest } from "./assetManifest";\nimport { XREstimatedLight } from "three/addons/webxr/XREstimatedLight.js";')
s=s.replace('const parsed = await Promise.all(fetched.map(async ({key, buffer, base}) => [key, (await loader.parseAsync(buffer, base)).scene] as const));\n    const assets = Object.fromEntries(parsed) as Record<AssetName, THREE.Group>;','''const parsed = await Promise.all(fetched.map(async ({key, buffer, base}) =>
      [key, await loader.parseAsync(buffer, base)] as const));
    const loadedAssets = Object.fromEntries(parsed);
    const assets = Object.fromEntries(parsed.map(([key,gltf])=>[key,gltf.scene])) as Record<AssetName, THREE.Group>;
    const doorClips = loadedAssets.door.animations;''')
s=s.replace('makePlacementRoom(assets.door, renderer, camera)','makePlacementRoom(assets.door, renderer, camera, doorClips)')
s=s.replace('makeARPlacement(assets.door,xrScene)','makeARPlacement(assets.door,xrScene,doorClips)')
s=s.replace('const arPortal = makePortal(assets, placementAR.door, portalSettings);','''const arPortal = makePortal(assets, placementAR.door, portalSettings);
    // The light estimate is used only for the door and a small entrance fill.
    // The rest of the garden retains its authored lighting.
    const xrEstimatedLight = new XREstimatedLight(renderer,false);
    xrEstimatedLight.addEventListener("estimationstart",()=>arPortal.setEstimatedLight(xrEstimatedLight));
    xrEstimatedLight.addEventListener("estimationend",()=>arPortal.setEstimatedLight(null));''')
s=s.replace('optionalFeatures: ["dom-overlay","local-floor"]','optionalFeatures: ["dom-overlay","local-floor","light-estimation"]')
s=s.replace('        arPortal.close();\n          placementAR.dispose();','        arPortal.close();\n          arPortal.setEstimatedLight(null);\n          placementAR.dispose();')
p.write_text(s,encoding='utf-8')
p=r/'public'/'assets'/'experience.json';s=p.read_text(encoding='utf-8').replace('door-from-gravity-sketch.glb','door-open-animated.glb');p.write_text(s,encoding='utf-8')
p=src/'assetManifest.ts';s=p.read_text(encoding='utf-8').replace('door-from-gravity-sketch.glb','door-open-animated.glb');p.write_text(s,encoding='utf-8')
print('Updated door asset loading and animated hierarchy, optional XR light estimation')
