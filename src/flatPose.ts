import * as THREE from "three";

export type FlatPosture="pending"|"upright"|"reclined";
const rad=THREE.MathUtils.degToRad;
const screenAxis=new THREE.Vector3(0,0,1);
const worldUp=new THREE.Vector3(0,1,0);
const deviceToCamera=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
const wrap=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle));

// DeviceOrientation gives rotation relative to gravity. The phone's back camera
// points along -Z; align the browser's sensor axes with Three's camera axes.
// No magnetometer heading is needed: yaw is relative to the first valid pose.
export class FlatPose {
 posture:FlatPosture="pending";
 yaw=0; pitch=0; roll=0;
 private reference=new THREE.Quaternion();
 private rotation=new THREE.Quaternion();
 private correction=new THREE.Quaternion();
 private local=new THREE.Quaternion();
 private twist=new THREE.Quaternion();
 private euler=new THREE.Euler();
 private direction=new THREE.Vector3();
 reset(){this.posture="pending";this.yaw=this.pitch=this.roll=0;}
 sample(alpha:number|null,beta:number|null,gamma:number|null,angle=0):boolean{
  if(alpha===null||beta===null||gamma===null||![alpha,beta,gamma,angle].every(Number.isFinite))return false;
  this.euler.set(rad(beta),rad(alpha),-rad(gamma),"YXZ");
  this.rotation.setFromEuler(this.euler).multiply(deviceToCamera)
   .multiply(this.correction.setFromAxisAngle(screenAxis,-rad(angle)));
  const previousYaw=this.yaw,previousPitch=this.pitch,previousRoll=this.roll,first=this.posture==="pending";
  if(first){
   this.direction.set(0,0,-1).applyQuaternion(this.rotation);
   // Reclining: all three axes use the initial pose as neutral. Upright:
   // align heading only; true gravity remains the pitch and roll reference.
   this.posture=this.direction.y>.72?"reclined":"upright";
   if(this.posture==="reclined")this.reference.copy(this.rotation).invert();
   else this.reference.setFromAxisAngle(worldUp,-Math.atan2(-this.direction.x,-this.direction.z));
  }
  // Apply the original reference even if the OS rotates the display. The screen
  // correction above accounts for new pixel axes without resetting the gaze.
  this.local.copy(this.reference).multiply(this.rotation);
  this.direction.set(0,0,-1).applyQuaternion(this.local);
  if(Math.abs(this.direction.y)<.995)this.yaw=wrap(Math.atan2(-this.direction.x,-this.direction.z));
  this.pitch=Math.asin(THREE.MathUtils.clamp(this.direction.y,-1,1));
  // Extract the remaining twist around the viewing axis after removing the
  // yaw/pitch swing. Keeping the last yaw near the poles avoids heading flips.
  this.euler.set(this.pitch,this.yaw,0,"YXZ");
  this.twist.setFromEuler(this.euler).invert().multiply(this.local);
  this.roll=wrap(2*Math.atan2(this.twist.z,this.twist.w));
  return first||Math.abs(wrap(this.yaw-previousYaw))>.001||Math.abs(this.pitch-previousPitch)>.001||Math.abs(wrap(this.roll-previousRoll))>.001;
 }
}
