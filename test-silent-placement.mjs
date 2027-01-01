import assert from 'node:assert/strict';
import {CUES,BY_ID,PREVIEWS,normalize} from './src/sound/sound-catalog.js';
import {cueForControl} from './src/sound/ui-feedback.js';
const retired=['door.place','door.materialize','door.solid','door.open','door.approach'];
for (const id of retired) {
 assert.equal(BY_ID[id].archived,true);
 assert.ok(!CUES.some(c=>c.id===id));
 assert.ok(!PREVIEWS.Door.events.some(([,event])=>event===id));
 assert.equal(normalize({cues:{[id]:{asset:'old-recording'}}}).cues[id].asset,'old-recording');
}
assert.equal(cueForControl('place-ar'),null);
assert.equal(cueForControl('place-screen'),null);
for (const id of ['door.knob','door.latch','door.hinge','garden.wind']) assert.ok(PREVIEWS.Door.events.some(([,event])=>event===id));
assert.equal(cueForControl('begin'),'ui.confirm');
console.log('Silent placement: archived assignments retained; active cues and UI correct.');
