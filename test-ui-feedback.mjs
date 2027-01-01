import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {normalize,UI_CUE_IDS} from "./src/sound/sound-catalog.js";
import {cueForControl,attachUIFeedback} from "./src/sound/ui-feedback.js";
const filename="452621__kyles__tap-B-doux.wav";
const old={version:1,cues:{"ui.click":{name:filename,asset:"test-tap",trim:0,fadeIn:.015},"ui.confirm":{name:filename,asset:"test-tap",trim:.025,fadeIn:.008,delay:.1}}};
const migrated=normalize(old);
assert.equal(migrated.version,3);
assert.equal(migrated.cues["ui.click"].trim,.003);
assert.equal(migrated.cues["ui.click"].fadeIn,.002);
assert.equal(migrated.cues["ui.click"].asset,"test-tap");
assert.equal(migrated.cues["ui.confirm"].trim,.025);
assert.equal(migrated.cues["ui.confirm"].fadeIn,.008);
assert.equal(migrated.cues["ui.confirm"].delay,.1);
for(const id of ["wake","enter-ar"])assert.equal(cueForControl(id),null);
assert.equal(cueForControl("begin"),"ui.confirm");
assert.equal(cueForControl("place-screen"),null);assert.equal(cueForControl("place-ar"),null);
for(const id of ["flat-home","xr-home","leave-tour","reset-ar","flat-enter-ar","flat-mrsha","xr-mrsha","motion","recenter","auto-height","home-share","flat-share","xr-share","exit-ar"])assert.ok(UI_CUE_IDS.includes(cueForControl(id)),id);
for(const id of ["home-share","flat-share","xr-share"])assert.equal(cueForControl(id),"ui.click");
const handlers={},calls=[];
attachUIFeedback({addEventListener:(type,fn)=>handlers[type]=fn},id=>{calls.push(id);return true;});
const control={id:"begin",disabled:false,closest:()=>null,matches:()=>false};
const ev={target:{closest:()=>control},button:0,isPrimary:true,pointerType:"mouse",detail:1};
handlers.pointerdown(ev);assert.deepEqual(calls,["ui.confirm"]);handlers.click(ev);assert.equal(calls.length,1);
handlers.click({...ev,detail:0});assert.equal(calls.length,2);
control.disabled=true;handlers.pointerdown(ev);handlers.click(ev);assert.equal(calls.length,2);control.disabled=false;
control.id="wake";handlers.pointerdown(ev);handlers.click(ev);assert.equal(calls.length,2);
control.id="enter-ar";handlers.pointerdown(ev);handlers.click(ev);assert.equal(calls.length,2);
console.log("Migration, all button mappings, down/click dedup, keyboard and disabled controls passed");
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
const browser=await playwright.chromium.launch({headless:true,args:["--enable-webgl","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/?soundLab=1");
 await page.evaluate(async filename=>{
  const {putAudio}=await import("/src/sound/sound-engine.js");
  // A silent test-only fixture; no real user recordings or settings are changed.
  const rate=22050,n=Math.round(rate*.117),wav=new Uint8Array(44+n*2),dv=new DataView(wav.buffer);
  for(const [offset,label] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]])wav.set(new TextEncoder().encode(label),offset);
  dv.setUint32(4,36+n*2,true);dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,rate,true);dv.setUint32(28,rate*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);dv.setUint32(40,n*2,true);
  const asset=await putAudio(new File([wav],filename,{type:"audio/wav"}),"test-tap");
  localStorage.setItem("ar-garden-sound-lab-v1",JSON.stringify({version:1,cues:{"ui.click":{asset,name:filename,fadeIn:.015,trim:0},"ui.confirm":{asset,name:filename,fadeIn:.015,trim:0}}}));
 },filename);
 await page.reload();
 await page.locator("#audio-enable").waitFor({state:"visible"});
 await page.evaluate(async()=>{
  const res=performance.getEntriesByType("resource").find(e=>new URL(e.name).pathname.endsWith("/src/sound/sound-preview.js"));
  const {engine}=await import(res.name);window.__uiEngine=engine;window.__uiCalls=[];window.__stageStops=[];
  const play=engine.play.bind(engine),stopAllExcept=engine.stopAllExcept.bind(engine);
  engine.play=(id,opts)=>{if(!id.startsWith("ui."))return play(id,opts);const at=engine.ctx.currentTime,p=play(id,opts),v=engine.voices.get(id);window.__uiCalls.push({id,at,start:v?.start??null});return p;};
  engine.stopAllExcept=(...ids)=>{window.__stageStops.push(ids);return stopAllExcept(...ids);};
 });
 await page.locator("#audio-enable").click();
 await page.waitForFunction(()=>window.__uiEngine.buffers.get("test-tap")?.getChannelData);
 await page.locator("#accept").click();await page.locator("#setup").waitFor({state:"visible"});
 let events=await page.evaluate(()=>window.__uiCalls);
 assert.equal(events.length,1);assert.equal(events[0].id,"ui.confirm");
 assert.ok(events[0].start!==null&&events[0].start-events[0].at<=.005,"Warm tap should schedule immediately");
 await page.locator("#begin").click();await page.locator("#dream").waitFor({state:"visible"});
 events=await page.evaluate(()=>window.__uiCalls);assert.equal(events.length,2);assert.equal(events[1].id,"ui.confirm");
 assert.ok(await page.evaluate(()=>window.__stageStops.every(ids=>ids.includes("ui.confirm")&&ids.includes("ui.click"))));
 await page.locator("#skip").click();await page.locator("#wake").waitFor({state:"visible",timeout:35000});
 events=await page.evaluate(()=>window.__uiCalls);assert.equal(events.length,3);assert.equal(events[2].id,"ui.click","back falls back to assigned click");
 await page.locator("#wake").click();await page.locator("#ready").waitFor({state:"visible",timeout:35000});
 assert.equal(await page.evaluate(()=>window.__uiCalls.length),3,"Wake must not tap");
 await page.locator("#flat-home").waitFor({state:"visible"});
 // Test pointer feedback without actually navigating or sharing.
 await page.locator("#flat-share").dispatchEvent("pointerdown",{button:0,isPrimary:true,pointerType:"mouse"});
 await page.locator("#flat-home").dispatchEvent("pointerdown",{button:0,isPrimary:true,pointerType:"mouse"});
 events=await page.evaluate(()=>window.__uiCalls);
 assert.equal(events.length,5);assert.equal(events[3].id,"ui.click");assert.equal(events[4].id,"ui.click");
 assert.deepEqual(errors,[]);
 console.log("Real app: warm immediate tap, Begin, stage preservation, fallback, silent Wake and interactive controls passed");
}finally{await browser.close();}
