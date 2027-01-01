import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import * as THREE from "three";
import {GroundEstimate} from "../src/groundEstimate.ts";

// Exercise the actual placement implementation (including async hit-test
// lifetime) using synthetic frame poses. No physical ARCore device is assumed.
registerHooks({resolve(specifier,context,nextResolve){
 if(specifier.startsWith("./")&&!/\\.[a-z]+$/i.test(specifier)&&context.parentURL?.endsWith(".ts"))
  return nextResolve(specifier+".ts",context);
 return nextResolve(specifier,context);
}});
const {makeARPlacement}=await import("../src/placement.ts");
const near=(a,b,tol=.03)=>assert.ok(Math.abs(a-b)<tol,String(a)+" vs "+String(b));
let now=0;
Object.defineProperty(globalThis,"performance",{configurable:true,value:{now:()=>now}});
globalThis.window=new EventTarget();
globalThis.XRRay=class {constructor(origin,direction){this.origin=origin;this.direction=direction;}};
const ground=new GroundEstimate();
ground.reset(0);
for(let i=0;i<5;i++){now=i*200;ground.observe(-.85,now,"wall-ray");ground.advance(now);}
assert.equal(ground.confirmed,true);near(ground.target,-.85);
for(let i=0;i<180;i++){now+=16.7;ground.advance(now);}
near(ground.height,-.85);
ground.observe(.7,now,"wall-ray");
assert.equal(ground.target,-.85);
for(let i=0;i<8;i++){now+=200;ground.observe(-.32,now,"wall-ray");ground.advance(now);}
near(ground.target,-.32);
for(let i=0;i<180;i++){now+=16.7;ground.advance(now);}
near(ground.height,-.32);
ground.reset();assert.equal(ground.height,undefined);
for(let i=0;i<4;i++){now+=200;ground.observe(-1.6,now,"aimed-floor");ground.advance(now);}
near(ground.height,-1.6);

const reference=new EventTarget(),viewerSpace=new EventTarget();
const sources=[];
const session={requestReferenceSpace:async()=>viewerSpace,requestHitTestSource:async options=>{
 const source={options,cancelled:false,cancel(){this.cancelled=true;}};
 sources.push(source);return source;
}};
const pose=(position,rotation=new THREE.Quaternion())=>{
 const matrix=new THREE.Matrix4().compose(position,rotation,new THREE.Vector3(1,1,1));
 return {transform:{matrix:matrix.elements,position,orientation:rotation}};
};
const result=(p)=>({getPose:()=>p});
const viewer=new THREE.Vector3(0,.75,2.4),wallQ=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2);
let aimX=0,floor=-.82,table=.40,aimFloor=false,hasSurface=true,emulatedPosition=true;
const frame={
 getViewerPose:()=>({...pose(viewer),emulatedPosition}),
 getHitTestResults(source){
  assert.ok(!source.cancelled,"cancelled source read");
  if(!hasSurface)return [];
  if(!source.options.offsetRay)return [result(aimFloor?pose(new THREE.Vector3(0,floor,1)):pose(new THREE.Vector3(aimX,1.1,0),wallQ))];
  const {x,z}=source.options.offsetRay.origin;
  return [result(pose(new THREE.Vector3(x,table,z))),result(pose(new THREE.Vector3(x,floor,z)))];
 }
};
const placement=makeARPlacement(new THREE.Group(),new THREE.Scene());
const tick=async(seconds)=>{
 for(let i=0;i<Math.round(seconds*60);i++){now+=1000/60;placement.update(frame,reference);await Promise.resolve();await Promise.resolve();}
};
await placement.init(session,true);placement.activate();await tick(3.2);
assert.equal(placement.diagnostics.confirmed,true);near(placement.hint.position.y,floor);
assert.equal(placement.hint.visible,true,"A provided pose and valid wall hit remain placeable even if emulatedPosition is reported");
assert.equal(sources.filter(s=>!s.cancelled).length,2);
assert.equal(sources.length,2,"stationary ray should not be recreated");
near(sources[1].options.offsetRay.origin.y,viewer.y+.15);
aimX=.85;await tick(1.0);near(placement.hint.position.x,.85);
assert.ok(sources.length===3&&sources[1].cancelled,"ray follows the current wall");
assert.ok(placement.adjustHeight(.25));await tick(.1);near(placement.hint.position.y,floor+.25);
placement.autoHeight();await tick(1.5);near(placement.hint.position.y,floor);
assert.ok(placement.place(),"Placement must not be gated by post-open tracking recovery");emulatedPosition=false;const fixed=placement.door.position.clone(),q=placement.door.quaternion.clone();
assert.equal(sources.filter(s=>!s.cancelled).length,1,"viewer source released at placement");
floor=-.35;aimX=-1.7;await tick(3.0);
near(placement.door.position.y,floor);near(placement.door.position.x,fixed.x);near(placement.door.position.z,fixed.z);
near(placement.door.quaternion.angleTo(q),0);
assert.ok(placement.adjustHeight(.30));await tick(.5);near(placement.door.position.y,floor+.30);
assert.equal(placement.diagnostics.manualHeight!==null,true);
placement.autoHeight();await tick(1.5);near(placement.door.position.y,floor);
hasSurface=false;await tick(1.2);near(placement.door.position.y,floor);
hasSurface=true;floor=-.65;await tick(2.5);near(placement.door.position.y,floor);
// A coordinate-space reset must invalidate the old ray and rebase a placed
// doorway using the supplied transform, rather than recenter on the viewer.
const previous=placement.door.position.clone();
const e=new Event("reset");
const inverse=new THREE.Matrix4().makeTranslation(-.2,.1,-.4);
Object.defineProperty(e,"transform",{value:{inverse:{matrix:inverse.elements}}});
reference.dispatchEvent(e);
near(placement.door.position.x,previous.x-.2);near(placement.door.position.y,previous.y+.1);near(placement.door.position.z,previous.z-.4);
assert.equal(sources.filter(s=>!s.cancelled).length,0);
floor+=.1;viewer.x-=.2;viewer.y+=.1;viewer.z-=.4;
await tick(1.0);assert.equal(sources.filter(s=>!s.cancelled).length,1);
placement.reset();await tick(.1);assert.equal(placement.isPlaced,false);
assert.ok(sources.some(s=>!s.cancelled&&!s.options.offsetRay),"viewer ray reacquired on reset");
placement.dispose();assert.equal(sources.filter(s=>!s.cancelled).length,0);
// Local-only fallback must accept a later direct floor scan as well.
await placement.init(session,false);placement.activate();aimFloor=true;await tick(1.1);
near(placement.diagnostics.height,floor);assert.equal(placement.diagnostics.source,"aimed-floor");
placement.dispose();
console.log("AR ground tests passed: initial floor correction, upward/downward refinement, live wall ray, furniture rejection, retained pose after tracking loss, placed XZ lock, source cleanup and direct scan.");

