import assert from "node:assert/strict";
import {XRTrackingRecovery,XRPostOpenPose,shouldMonitorGardenTracking} from "../src/xrTrackingRecovery.ts";
assert.equal(shouldMonitorGardenTracking(false,false),false); // scanning
assert.equal(shouldMonitorGardenTracking(true,false),false); // placed, appearing, opening
assert.equal(shouldMonitorGardenTracking(false,true),false);
assert.equal(shouldMonitorGardenTracking(true,true),true); // fully opened
const poseQuality=new XRPostOpenPose();
assert.equal(poseQuality.usable({emulatedPosition:true},"visible"),true); // runtimes that never expose measured positions
assert.equal(poseQuality.usable({emulatedPosition:false},"visible"),true);
assert.equal(poseQuality.usable({emulatedPosition:true},"visible"),false); // actual degradation
assert.equal(poseQuality.usable(null,"visible"),false);
assert.equal(poseQuality.usable({emulatedPosition:false},"hidden"),false);
assert.equal(poseQuality.usable({emulatedPosition:false},undefined),true);
poseQuality.reset();
assert.equal(poseQuality.usable({emulatedPosition:true},"visible"),true);
const r=new XRTrackingRecovery();
const step=(time,usable=true,placed=true,visible=true,anchor=true)=>r.update(time,usable,placed,visible,anchor);
assert.equal(step(1000).clock,1000);
assert.equal(step(1100,true,true,false).state,"tracking"); // looking away isn't tracking loss
assert.equal(step(1200,false).state,"tracking"); // one lost frame
assert.equal(step(1217).state,"tracking");
assert.equal(r.clock,1217);
assert.equal(step(1300,false).state,"tracking");
assert.equal(step(1799,false).state,"tracking"); // 499 ms: no visible recovery
assert.equal(step(1799,true).state,"tracking"); // recovery without a marker or clock pause
assert.equal(step(1900,false).state,"tracking");
assert.equal(step(2399,false).state,"tracking");
assert.equal(step(2400,false).state,"lost"); // 500 ms: genuine outage
assert.equal(r.clock,2399);
assert.equal(step(6400,false).hint,1);
const search=step(6500,true,true,false);assert.equal(search.state,"searching");assert.equal(search.hint,0);
assert.equal(step(7100,true,true,false).clock,2399);
assert.equal(step(7200,true).state,"searching");
assert.equal(step(7649,true).state,"searching");
assert.equal(step(7650,true).state,"tracking");
assert.equal(r.clock,2399); // no countdown/animation jump
assert.equal(step(7700).clock,2449);
assert.equal(step(7800,false).state,"tracking");
assert.equal(step(8300,false).state,"lost");
assert.equal(step(8400,true).state,"searching");
assert.equal(step(8500,false).state,"lost"); // intermittent poses cannot resume
assert.equal(step(8600,true,true,true,false).state,"relocate");
assert.equal(step(8800,true,true,true,false).state,"relocate");
assert.equal(step(8900,true,false).state,"relocate");
assert.equal(step(9250,true,false).state,"tracking");
r.reset();
assert.equal(step(0,false,false).state,"tracking");
assert.equal(step(500,false,false).state,"lost");
assert.equal(step(600,true,false).state,"lost");
assert.equal(step(950,true,false).state,"tracking");
r.reset();
assert.equal(step(0).state,"tracking");
assert.equal(step(10,true,true,true,false).state,"tracking"); // invalid anchor also waits
assert.equal(step(510,true,true,true,false).state,"relocate");
console.log("XR recovery tests passed: single-frame and sub-500 ms dropouts, exact threshold, repeated loss, reacquisition, paused timing, invalid anchor and re-placement.");
