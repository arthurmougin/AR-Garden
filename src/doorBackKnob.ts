import * as THREE from "three";

/**
 * Add the missing garden-facing knob without modifying either the GLB source
 * or its texture-compressed variant.
 *
 * The fixed escutcheon is mirrored across the leaf centre plane. The stem
 * and grip are mirrored under the *existing animated knob pivot*, so the
 * OpenDoor clip naturally drives both grips as one mechanical shaft.
 *
 * Source glTF coordinates: X = door thickness, Y = vertical, Z = width.
 * The door's panel is scaled by 100 in the authored hierarchy.
 */
export function addBackKnob(doorModel: THREE.Object3D): boolean {
  const panel=doorModel.getObjectByName("door_panel_1");
  const front=doorModel.getObjectByName("knob");
  const pivot=doorModel.getObjectByName("Knob_Pivot__turn_30deg");
  const offset=doorModel.getObjectByName("Knob_Offset__preserve_rest_position");
  if (!(panel instanceof THREE.Mesh) || !(front instanceof THREE.Mesh) || !pivot || !offset) {
    console.warn("Rear knob: missing expected authored door nodes");
    return false;
  }
  if(panel.getObjectByName("RearKnob_Fixed_Mirror"))return true;

  // A geometry-space midpoint is stable even if the whole GLB is repositioned
  // or its parent group is rotated to face the camera.
  panel.geometry.computeBoundingBox();
  const bounds=panel.geometry.boundingBox;
  if(!bounds)return false;
  const centreX=(bounds.min.x+bounds.max.x)*.5;

  const fixedMirror=new THREE.Group();
  fixedMirror.name="RearKnob_Fixed_Mirror";
  fixedMirror.position.x=2*centreX;
  fixedMirror.scale.x=-1;
  const escutcheon=front.clone(false);
  escutcheon.name="knob_rear_escutcheon";
  fixedMirror.add(escutcheon);
  panel.add(fixedMirror);

  // The animated pivot has a nonzero X offset; compensate in its own space
  // to mirror the original handle about the SAME panel centre plane.
  const movableMirror=new THREE.Group();
  movableMirror.name="RearKnob_Moving_Mirror";
  movableMirror.position.x=2*(centreX-pivot.position.x);
  movableMirror.scale.x=-1;
  for(const part of offset.children){
    const cloned=part.clone(true);
    cloned.name="knob_rear_"+part.name;
    movableMirror.add(cloned);
  }
  // Match the source offset node's transform. It is an inverse-pivot
  // translation in the authored GLB (and should not be discarded).
  const restoredOffset=new THREE.Group();
  restoredOffset.name="RearKnob_Offset";
  restoredOffset.position.copy(offset.position);
  restoredOffset.quaternion.copy(offset.quaternion);
  restoredOffset.scale.copy(offset.scale);
  restoredOffset.add(...movableMirror.children);
  movableMirror.add(restoredOffset);
  pivot.add(movableMirror);
  return true;
}
