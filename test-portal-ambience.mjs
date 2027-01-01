import assert from "node:assert/strict";
import * as THREE from "three";
import {doorwayMixGains,doorwayListenerMix,gardenMixGain} from "./src/sound/garden-mix.js";
import {SoundEngine} from "./src/sound/sound-engine.js";
import {defaults,MR_DURATION,MR_PERFORMANCE_DURATION,WRITING_START,WRITING_DURATION,PREVIEWS} from "./src/sound/sound-catalog.js";
import fs from "node:fs";
const a={left:-.45,right:.45,bottom:.06,top:2,z:0};
const at=(z,open=1)=>doorwayMixGains(open,[0,1.58,z],a);
assert.equal(at(.1,0).room,1);
assert.deepEqual(at(.1),{garden:1,room:0});
assert.equal(at(3).room,1);
assert.ok(at(3).garden>0);
assert.ok(at(.8).garden>at(1.3).garden&&at(.8).room<at(1.3).room);
assert.ok(at(.1,.4).room>0&&at(.1,.4).room<1);
assert.equal(doorwayMixGains(1,[2,1.58,.1],a).room,1);
assert.equal(doorwayMixGains(1,[0,1.58,2],a,true).room,0);
const door=new THREE.Group(),camera=new THREE.PerspectiveCamera(60,9/16,.01,100);
function real(x,y,z,lookZ=-1){
 camera.position.set(x,y,z);camera.lookAt(x,y,lookZ);camera.updateMatrixWorld(true);door.updateMatrixWorld(true);
 return doorwayListenerMix(camera,door,a,1);
}
assert.equal(real(0,1,.1).room,0);
assert.ok(real(0,1.58,.8).room>0);
assert.equal(real(0,1,3).room,1);
assert.equal(real(0,1,.1,1).room,1); // facing back into the inn
// A narrow view can be entirely inside the aperture even before the listener
// moves to the near plane. The gain is then zero, until the view opens again.
camera.fov=8;camera.updateProjectionMatrix();assert.equal(real(0,1,1.65).room,0);
camera.fov=60;camera.updateProjectionMatrix();assert.ok(real(0,1,1.65).room>0);
// The actual engine gates an existing continuous voice; no stop/restart.
const cfg=defaults(),eng=new SoundEngine(cfg);eng.ctx={currentTime:1};
const fake=id=>({id,gate:{gain:{value:0,setTargetAtTime(v){this.value=v;}}}});
const inn=fake("room"),wind=fake("garden.wind"),mrsha=fake("mrsha.music"),step=fake("mrsha.run"),writing=fake("write.finish");
for(const v of [inn,wind,mrsha,step,writing])eng.voices.set(v.id,v);
eng.setSpatial({},1,true,at(.1));assert.equal(inn.gate.gain.value,0);assert.equal(wind.gate.gain.value,1);
eng.setSpatial({},1,true,at(2));assert.equal(inn.gate.gain.value,1);assert.ok(wind.gate.gain.value<1);
for(const v of [mrsha,step,writing])assert.equal(v.gate.gain.value,wind.gate.gain.value);
eng.setSpatial({},1,true,at(.1));for(const v of [mrsha,step,writing]){assert.equal(v.gate.gain.value,1);assert.equal(eng.voices.get(v.id),v);}
assert.equal(eng.voices.get("room"),inn);
assert.equal(gardenMixGain("garden.wind",[0,0,-1],0),0);
assert.equal(cfg.cues.room.fadeIn,2.5);
const mix=JSON.parse(fs.readFileSync("src/sound/production-mix.json","utf8"));
assert.equal(mix.settings.cues.room.fadeIn,2.5);
assert.equal(mix.settings.cues.room.volume,.72);assert.equal(cfg.cues.room.volume,.72);
assert.ok(Math.abs(MR_DURATION-MR_PERFORMANCE_DURATION-3)<1e-6);
assert.ok(Math.abs(MR_PERFORMANCE_DURATION-WRITING_START-WRITING_DURATION-3)<1e-6);
assert.equal(PREVIEWS.Mrsha.length,MR_DURATION);
assert.equal(PREVIEWS.Mrsha.events[0][2],MR_PERFORMANCE_DURATION);
console.log("PASS: actual camera projection, doorway proximity, reversible room voice, music limit and 3-second rest.");
