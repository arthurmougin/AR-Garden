import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {EditHistory} from "./src/sound/edit-history.js";

const h=new EditHistory({volume:1},3);
assert.equal(h.canUndo,false);
h.record({volume:.8},{group:"volume",label:"volume"});h.record({volume:.6},{group:"volume",label:"volume"});
h.endGroup();assert.equal(h.undo().config.volume,1);assert.equal(h.redo().config.volume,.6);
h.record({volume:.7});h.undo();h.record({volume:.9});assert.equal(h.canRedo,false);
h.record({volume:1});h.record({volume:1.1});h.record({volume:1.2});assert.equal(h.past.length,3);
console.log("History unit checks: grouping, redo, branch invalidation, limit");

const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
const browser=await playwright.chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/sound-lab.html");await page.locator(".cue").first().waitFor();
 const cfg=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")));
 const undo=page.locator("#undo"),redo=page.locator("#redo");
 assert.ok(await undo.isDisabled());assert.ok(await redo.isDisabled());
 const range=page.locator("#range-volume");
 async function drag(loc,values){await loc.evaluate((el,values)=>{el.dispatchEvent(new Event("pointerdown"));for(const value of values){el.value=String(value);el.dispatchEvent(new Event("input",{bubbles:true}));}el.dispatchEvent(new Event("change",{bubbles:true}));},values);}
 await drag(range,[.7,.6,.5]);assert.equal((await cfg()).cues["ui.click"].volume,.5);
 await range.focus();await page.keyboard.press("Control+z");assert.equal((await cfg()).cues["ui.click"].volume,.8);assert.ok(await undo.isDisabled());
 await page.keyboard.press("Control+y");assert.equal((await cfg()).cues["ui.click"].volume,.5);
 await undo.click();await page.keyboard.press("Control+Shift+z");assert.equal((await cfg()).cues["ui.click"].volume,.5);
 await undo.click();await drag(range,[.6]);assert.ok(await redo.isDisabled());
 await page.locator("#search").focus();await page.keyboard.press("Control+z");assert.equal((await cfg()).cues["ui.click"].volume,.6); // keep native text undo
 await page.locator("#num-fadeIn").fill("0.3");await page.locator("#num-fadeIn").press("Tab");assert.equal((await cfg()).cues["ui.click"].fadeIn,.3);
 await undo.click();const beforeToggle=await cfg();assert.notEqual(beforeToggle.cues["ui.click"].fadeIn,.3);
 const mute=page.locator('[data-bool="mute"]');await mute.check();assert.equal((await cfg()).cues["ui.click"].mute,true);await undo.click();assert.equal((await cfg()).cues["ui.click"].mute,false);await redo.click();assert.equal((await cfg()).cues["ui.click"].mute,true);
 await page.locator("#reset-cue").click();assert.equal((await cfg()).cues["ui.click"].volume,.8);await undo.click();assert.equal((await cfg()).cues["ui.click"].volume,.6);
 await drag(page.locator("#master"),[.8,.7,.65]);assert.equal((await cfg()).master,.65);await undo.click();assert.equal((await cfg()).master,.85);await redo.click();assert.equal((await cfg()).master,.65);
 await page.locator(".mixer summary").click();await drag(page.locator("#bus-Menu"),[.8,.6]);assert.equal((await cfg()).buses.Menu,.6);await undo.click();assert.equal((await cfg()).buses.Menu,1);
 console.log("Editor keyboard, buttons, slider grouping, text focus, timing, toggle, reset and mixers verified");

 // Assign a small synthetic silence fixture in an isolated browser context only.
 const sr=22050,n=sr/2|0,wav=Buffer.alloc(44+n*2);wav.write("RIFF",0);wav.writeUInt32LE(36+n*2,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);
 await page.locator("#audio-file").setInputFiles({name:"history-test.wav",mimeType:"audio/wav",buffer:wav});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).cues["ui.click"].asset);
 const assigned=(await cfg()).cues["ui.click"].asset;
 await undo.click();assert.equal((await cfg()).cues["ui.click"].asset,"");await redo.click();assert.equal((await cfg()).cues["ui.click"].asset,assigned);
 await page.locator("#clear-cue").click();assert.equal((await cfg()).cues["ui.click"].asset,"");await undo.click();assert.equal((await cfg()).cues["ui.click"].asset,assigned);
 await page.locator("#reset-cue").click();assert.equal((await cfg()).cues["ui.click"].asset,assigned); // reset preserves recording
 const before=await cfg();const imported=structuredClone(before);imported.cues["ui.click"].volume=.12;imported.cues["ui.click"].name="imported.wav";
 const newBytes=Buffer.from(wav);newBytes.writeInt16LE(1234,44);
 const project={format:"ar-garden-sound-project-v1",settings:imported,files:{[assigned]:{name:"imported.wav",data:"data:audio/wav;base64,"+newBytes.toString("base64")}}};
 await page.locator("#import-file").setInputFiles({name:"history-test.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(project))});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).cues["ui.click"].volume===.12);
 const newId=(await cfg()).cues["ui.click"].asset;assert.notEqual(newId,assigned);
 const sample=key=>page.evaluate(async key=>{const {getAudio}=await import("/src/sound/sound-engine.js");return new DataView(await (await getAudio(key)).arrayBuffer()).getInt16(44,true);},key);
 assert.equal(await sample(assigned),0);assert.equal(await sample(newId),1234);
 await undo.click();assert.deepEqual(await cfg(),before);assert.equal(await sample(assigned),0);
 await redo.click();assert.equal((await cfg()).cues["ui.click"].asset,newId);assert.equal(await sample(newId),1234);
 console.log("Assignment/removal/reset/import undo and redo verified, original audio blobs preserved");
 await page.reload();await page.locator(".cue").first().waitFor();assert.ok(await undo.isDisabled());assert.ok(await redo.isDisabled());assert.equal((await cfg()).cues["ui.click"].asset,newId);
 assert.deepEqual(errors,[]);console.log("Reload persistence and fresh session history verified; no page errors");
}finally{await browser.close();}
