import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {defaults,normalize} from "./src/sound/sound-catalog.js";
const old=defaults();old.version=2;old.cues["mrsha.tumble"]={...old.cues["mrsha.tumble"],name:"rolling.wav",refDistance:15,volume:1.81,delay:-1.978,duration:3.927};
const migrated=normalize(old);assert.equal(migrated.version,3);assert.equal(migrated.mrshaGardenGain,.5);assert.equal(migrated.cues["mrsha.tumble"].refDistance,55);assert.equal(migrated.cues["mrsha.tumble"].volume,1.4);assert.equal(migrated.cues["mrsha.tumble"].delay,-1.978);assert.equal(migrated.cues["mrsha.tumble"].duration,3.927);
old.cues["mrsha.tumble"].refDistance=25;assert.equal(normalize(old).cues["mrsha.tumble"].refDistance,25);assert.equal(normalize(old).cues["mrsha.tumble"].volume,1.81);
migrated.cues["mrsha.tumble"].refDistance=15;assert.equal(normalize(migrated).cues["mrsha.tumble"].refDistance,15);
const req=createRequire(import.meta.url);let pw;try{pw=req("playwright")}catch{pw=req("../AR-Garden-gaussian/node_modules/playwright")}
const browser=await pw.chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.evaluate(async()=>{const {SoundEngine}=await import("/src/sound/sound-engine.js");const {defaults}=await import("/src/sound/sound-catalog.js");const config=defaults();config.buses.Garden=.8;config.mrshaGardenGain=.5;const eng=new SoundEngine(config);await eng.unlock();window.__focusEngine=eng;eng.setGardenFocus(true);});
 await page.waitForFunction(()=>Math.abs(window.__focusEngine.buses.Garden.gain.value-.4)<.02,null,{timeout:5000});
 await page.evaluate(()=>window.__focusEngine.setGardenFocus(false));
 await page.waitForFunction(()=>Math.abs(window.__focusEngine.buses.Garden.gain.value-.8)<.025,null,{timeout:5000});
 await page.evaluate(()=>window.__focusEngine.mute());
 await page.locator("details").filter({has:page.locator("h2",{hasText:"Mix groups"})}).locator("summary").click();
 await page.locator("#mrsha-garden-gain").fill("0.65");
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).mrshaGardenGain),.65);
 await page.locator("#undo").click();assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).mrshaGardenGain),.5);
 await page.locator("#timeline-tab").click();await page.locator("#scene").selectOption("Mrsha");assert.ok(await page.locator("#monitor-garden").isChecked());
 const wind=page.locator(".cue").filter({hasText:"Meadow"}).first();
 await wind.click();
 const rate=22050,n=rate,wav=Buffer.alloc(44+n*2);wav.write("RIFF",0);wav.writeUInt32LE(36+n*2,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);
 await page.locator("#audio-file").setInputFiles({name:"garden-test.wav",mimeType:"audio/wav",buffer:wav});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1"))?.cues["garden.wind"]?.asset);
 await page.locator("#play").click();
 await page.waitForFunction(()=>[...document.querySelectorAll(".log-entry")].some(el=>el.textContent.includes("Meadow")&&el.textContent.includes("trigger")));
 await page.locator("#stop").click();await page.locator("#clear-log").click();await page.locator("#monitor-garden").uncheck();await page.locator("#play").click();await page.waitForTimeout(300);
 assert.ok(!(await page.locator("#event-log").textContent()).includes("Meadow"));await page.locator("#stop").click();
 assert.deepEqual(errors,[]);
 console.log("Character focus: migration, user override, smoothly duck and restore, editable persisted setting, undo, garden monitor/solo verified.");
}finally{await browser.close()}
