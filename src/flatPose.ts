import * as THREE from "three";

export type FlatPosture="pending"|"upright"|"reclined";
const rad=THREE.MathUtils.degToRad;
const screenAxis=new THREE.Vector3(0,0,1);
const deviceToCamera=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
const wrap=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle));

// DeviceOrientation gives rotation relative to gravity. The phone's back camera
// points along -Z; align the browser's sensor axes with Three's camera axes.
// No magnetometer heading is needed: yaw is relative to the first valid pose.
export class FlatPose {
 posture:FlatPosture="pending";
 yaw=0; pitch=0;
 private reference=new THREE.Quaternion();
 private rotation=new THREE.Quaternion();
 private correction=new THREE.Quaternion();
 private euler=new THREE.Euler();
 private direction=new THREE.Vector3();
 private referenceYaw=0;
 private screenAngle:number|undefined;
 reset(){this.posture="pending";this.yaw=this.pitch=this.referenceYaw=0;this.screenAngle=undefined;}
 sample(alpha:number|null,beta:number|null,gamma:number|null,angle=0):boolean{
  if(alpha===null||beta===null||gamma===null||![alpha,beta,gamma,angle].every(Number.isFinite))return false;
  this.euler.set(rad(beta),rad(alpha),-rad(gamma),"YXZ");
  this.rotation.setFromEuler(this.euler).multiply(deviceToCamera)
   .multiply(this.correction.setFromAxisAngle(screenAxis,-rad(angle)));
  this.direction.set(0,0,-1).applyQuaternion(this.rotation);
  if(this.screenAngle!==undefined&&angle!==this.screenAngle)this.reset();
  this.screenAngle=angle;
  const previousYaw=this.yaw,previousPitch=this.pitch,first=this.posture==="pending";
  if(first){
   // A screen facing a reclining user, back camera pointing at the ceiling,
   // is a legitimate neutral view. For an upright user, keep actual gravity
   // as the vertical reference, including the phone's real pitch.
   this.posture=this.direction.y>.72?"reclined":"upright";
   this.reference.copy(this.rotation).invert();
   this.referenceYaw=Math.atan2(-this.direction.x,-this.direction.z);
  }
  if(this.posture==="reclined"){
   this.direction.set(0,0,-1).applyQuaternion(this.rotation).applyQuaternion(this.reference);
   this.yaw=Math.abs(this.direction.y)>.995?this.yaw:Math.atan2(-this.direction.x,-this.direction.z);
  }else if(Math.abs(this.direction.y)<.995){
   this.yaw=wrap(Math.atan2(-this.direction.x,-this.direction.z)-this.referenceYaw);
  }
  this.pitch=Math.asin(THREE.MathUtils.clamp(this.direction.y,-1,1));
  return first||Math.abs(wrap(this.yaw-previousYaw))>.001||Math.abs(this.pitch-previousPitch)>.001;
 }
}
