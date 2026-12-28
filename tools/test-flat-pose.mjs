import assert from "node:assert/strict";
import * as THREE from "three";
import {FlatPose} from "../src/flatPose.ts";
const p=new FlatPose();
const near=(a,b,tol=.03)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
assert.equal(p.sample(null,90,0),false);
p.sample(0,90,0);assert.equal(p.posture,"upright");near(p.pitch,0);near(p.yaw,0);
p.sample(20,105,0);near(p.pitch,Math.PI/12);near(Math.abs(p.yaw),Math.PI/9);
p.reset();p.sample(42,180,0);assert.equal(p.posture,"reclined");near(p.yaw,0);near(p.pitch,0);
p.sample(42,165,0);near(Math.abs(p.pitch),Math.PI/12);
p.reset();p.sample(71,75,0);assert.equal(p.posture,"upright");near(p.pitch,-Math.PI/12);
p.sample(71,75,0,90);near(p.yaw,0);
// Generate sensor triples from known camera quaternions (inverse of the
// DeviceOrientation axis conversion), to isolate each physical axis.
const axes=new THREE.Euler(),x=new THREE.Vector3(1,0,0),z=new THREE.Vector3(0,0,1);
const qx=new THREE.Quaternion().setFromAxisAngle(x,Math.PI/2);
const deg=THREE.MathUtils.radToDeg;
const camera=(pitch,yaw,roll)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,roll,"YXZ"));
function feed(q,angle=0){
 const sensor=q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(z,THREE.MathUtils.degToRad(angle))).multiply(qx);
 axes.setFromQuaternion(sensor,"YXZ");
 return p.sample(deg(axes.y),deg(axes.x),-deg(axes.z),angle);
}
p.reset();feed(camera(0,0,0));assert.equal(feed(camera(0,0,.4)),true);near(p.yaw,0);near(p.pitch,0);near(p.roll,.4);
feed(camera(.23,.36,-.5));near(p.yaw,.36);near(p.pitch,.23);near(p.roll,-.5);
// OS rotates its screen axes; the same relative rendered view must persist.
feed(camera(.23,.36,-.5),90);near(p.yaw,.36);near(p.pitch,.23);near(p.roll,-.5);
p.reset();const reclined=camera(Math.PI/2,0,0);feed(reclined);
assert.equal(p.posture,"reclined");near(p.roll,0);
feed(reclined.clone().multiply(camera(.15,.25,.6)));near(p.yaw,.25);near(p.pitch,.15);near(p.roll,.6);
feed(reclined.clone().multiply(camera(.15,.25,-.6)),270);near(p.yaw,.25);near(p.pitch,.15);near(p.roll,-.6);
console.log("Flat pose tests passed: standing gravity, relative yaw, reclining neutral, pitch, roll, and screen rotation without rebasing.");
