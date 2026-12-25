from pathlib import Path
src=Path(__file__).resolve().parents[1]/"src"
file=src/"createScene.ts";s=file.read_text(encoding="utf-8")
start=s.index('const assetPaths = {')
end=s.index('export type LoadUpdate = ',start)
s=s[:start]+'''type AssetName = "garden" | "sky" | "door";
'''+s[end:]
s=s.replace('import { makePortal } from "./portal";','import { makePortal } from "./portal";\nimport { getExperienceManifest } from "./assetManifest";')
s=s.replace('  const renderer = initRenderer();','''  const manifest = await getExperienceManifest();
  const assetPaths = {garden:manifest.garden, sky:manifest.sky,door:manifest.door};
  const renderer = initRenderer();''')
s=s.replace('    const screenPortal = makePortal(assets, room.door);','''    const portalSettings = {sourceEntrance: new THREE.Vector3(...manifest.gardenEntrance), gardenYaw:manifest.gardenYawRadians};
    const screenPortal = makePortal(assets, room.door, portalSettings);''')
s=s.replace('    const arPortal = makePortal(assets, placementAR.door);','    const arPortal = makePortal(assets, placementAR.door, portalSettings);')
file.write_text(s,encoding="utf-8")
file=src/"portal.ts";s=file.read_text(encoding="utf-8")
s=s.replace('export function makePortal(assets: {garden: THREE.Group; sky: THREE.Group}, door: THREE.Group) {','''export function makePortal(
  assets: {garden: THREE.Group; sky: THREE.Group}, door: THREE.Group,
  options: {sourceEntrance: THREE.Vector3;gardenYaw:number} = {
    sourceEntrance:PORTAL_CONFIG.sourceEntrance,gardenYaw:PORTAL_CONFIG.gardenYaw,
  }
) {''')
s=s.replace('source.rotation.y = PORTAL_CONFIG.gardenYaw;','source.rotation.y = options.gardenYaw;')
s=s.replace('const entrance = PORTAL_CONFIG.sourceEntrance.clone().applyAxisAngle(new THREE.Vector3(0,1,0),PORTAL_CONFIG.gardenYaw);','const entrance = options.sourceEntrance.clone().applyAxisAngle(new THREE.Vector3(0,1,0),options.gardenYaw);')
file.write_text(s,encoding="utf-8")
print("manifest linked")
