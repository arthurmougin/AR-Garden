import assert from "node:assert/strict";
import {XRTrackingRecovery} from "../src/xrTrackingRecovery.ts";
const r=new XRTrackingRecovery();
const step=(time,usable=true,placed=true,visible=true,anchor=true)=>r.update(time,usable,placed,visible,anchor);
assert.equal(step(1000).clock,1000);
assert.equal(step(1100,true,true,false).state,"tracking"); // looking away is not tracking loss
assert.equal(step(1200,false).state,"lost");
assert.equal(step(6200,false).hint,1);
const search=step(6300,true,true,false);assert.equal(search.state,"searching");assert.equal(search.hint,0);
assert.equal(step(6900,true,true,false).clock,1100);
assert.equal(step(7000,true).state,"searching");
assert.equal(step(7449,true).state,"searching");
assert.equal(step(7450,true).state,"tracking");
assert.equal(r.clock,1100); // no countdown/animation jump
assert.equal(step(7500).clock,1150);
assert.equal(step(7600,false).state,"lost");
assert.equal(step(7800,true).state,"searching");
assert.equal(step(7900,false).state,"lost"); // intermittent poses cannot resume
assert.equal(step(8100,true,true,true,false).state,"relocate");
assert.equal(step(8300,true,true,true,false).state,"relocate");
assert.equal(step(8400,true,false).state,"relocate");
assert.equal(step(8750,true,false).state,"tracking"); // Move chooses a new anchor
r.reset();
assert.equal(step(0,false,false).state,"lost");
assert.equal(step(100,true,false).state,"lost");
assert.equal(step(450,true,false).state,"tracking");
console.log("XR recovery tests passed: loss, looking away, reacquisition, paused timing, invalid anchor and re-placement.");
