import assert from "node:assert/strict";
import {XRPacing} from "../src/xrPacing.ts";
let t=0;
const pacing=new XRPacing();
function run(hz,seconds,reported){for(let i=0;i<hz*seconds;i++){pacing.tick(t,reported);t+=1000/hz;}}
run(60,5);assert.equal(pacing.state.slow,false);assert.equal(pacing.state.target,60);
run(25,6);assert.equal(pacing.state.slow,true);
run(60,8);assert.equal(pacing.state.slow,false);
pacing.reset();t=0;run(30,8);assert.equal(pacing.state.slow,false);assert.equal(pacing.state.target,30);
pacing.reset();t=0;run(20,7,60);assert.equal(pacing.state.slow,true);
console.log("XR pacing tests passed: 60 Hz, overload, recovery, native 30 Hz, reported 60 Hz.");
