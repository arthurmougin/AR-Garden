import assert from "node:assert/strict";
import {gardenMixGain,rotateListeningPosition} from "./src/sound/garden-mix.js";
import {CUES,BY_ID,PREVIEWS,normalize,GARDEN_CUE_IDS} from "./src/sound/sound-catalog.js";
assert.deepEqual(CUES.filter(c=>c.group==="Garden").map(c=>c.id),GARDEN_CUE_IDS);
for(const id of ["garden","garden.birds","garden.mushrooms"]){
 assert.equal(BY_ID[id].archived,true);
 assert.equal(normalize({cues:{[id]:{asset:"old"}}}).cues[id].asset,"old");
 assert.ok(!PREVIEWS.Garden.events.some(([,event])=>event===id));
}
assert.deepEqual(PREVIEWS.Garden.events.map(([,id])=>id),GARDEN_CUE_IDS);
assert.equal(gardenMixGain("garden.wind",[0,0,-1],0),0);
assert.ok(gardenMixGain("garden.wind",[0,0,-1],.18)>gardenMixGain("garden.pond",[0,0,-1],.18));
assert.equal(gardenMixGain("garden.wind",[0,0,1],1),1);
assert.equal(gardenMixGain("garden.pond",[0,0,-1],1),1);
assert.equal(gardenMixGain("garden.pond",[0,0,1],1),.32);
assert.ok(gardenMixGain("garden.pond",[-15,0,-20],1)<gardenMixGain("garden.pond",rotateListeningPosition([-15,0,-20],-36.87),1));
assert.equal(gardenMixGain("garden.pond",[0,0,1],1,false),1);
console.log("Garden mix: three active layers, aperture fade, directional focus, archived assignments retained.");
