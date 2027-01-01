import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {STROKES,PREVIEWS,WRITING_DURATION,MR_DURATION,defaults,STORAGE,BY_ID} from "./src/sound/sound-catalog.js";
import {WRITING_RECORDINGS} from "./src/sound/writing-timing.js";
import fs from "node:fs";
const manifest=JSON.parse(fs.readFileSync("public/assets/gaussian-experience/mrsha/manifest.json")).finaleExport.writingStrokes;
assert.deepEqual(STROKES.map(([id])=>id),manifest.map(x=>x.stroke));
assert.equal(WRITING_DURATION,16.808);
assert.equal(MR_DURATION,33.158);
for(let i=1;i<STROKES.length;i++)assert(STROKES[i][2]>=STROKES[i-1][2]+STROKES[i-1][1]-.00001);
assert.deepEqual(PREVIEWS.Writing.events.slice(0,-1),STROKES.map(([id,d,t])=>[t,"write."+id,d]));
const require=createRequire(import.meta.url);
let p;try{p=require("playwright")}catch{p=require("../AR-Garden-gaussian/node_modules/playwright")}
const browser=await p.chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 const cfg=defaults();Object.assign(cfg.cues["mrsha.music"],{asset:"sentinel-music",name:"untouched music",delay:1.75,volume:.23,duration:12.34});
 cfg.cues["garden.wind"].volume=.123;
 await page.addInitScript(({key,cfg})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(cfg))},{key:STORAGE,cfg});
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.waitForFunction(key=>localStorage.getItem(key+":writing-recordings-v1")==="1",STORAGE,{timeout:30000});
 const current=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),STORAGE);
 assert.deepEqual(current.cues["mrsha.music"],cfg.cues["mrsha.music"]);
 assert.deepEqual(current.cues["garden.wind"],cfg.cues["garden.wind"]);
 for(const s of WRITING_RECORDINGS){const q=current.cues["write."+s.id];assert.equal(q.name,s.file);assert.equal(q.trim,s.trim);assert.equal(q.clipEnd,s.clipEnd);assert.equal(q.duration,s.duration);assert.equal(q.volume,s.volume);assert.equal(q.loop,false);}
 await page.locator("#timeline-tab").click();await page.locator("#scene").selectOption("Writing");
 assert.equal(await page.locator(".track").count(),18);assert(await page.locator("#load-writing-recordings").isVisible());
 // Render all clips with the actual browser audio decoder and the calibrated gains.
 const metering=await page.evaluate(async({key,events,total})=>{
  const c=JSON.parse(localStorage.getItem(key));
  const {getAudio}=await import("/src/sound/sound-engine.js");
  const ctx=new OfflineAudioContext(1,Math.ceil(total*48000),48000);
  const buffers=new Map();
  for(const [id,d,t] of events){
   const q=c.cues["write."+id];
   if(!buffers.has(q.asset))buffers.set(q.asset,await ctx.decodeAudioData(await (await getAudio(q.asset)).arrayBuffer()));
   const source=ctx.createBufferSource(), gain=ctx.createGain();source.buffer=buffers.get(q.asset);source.connect(gain).connect(ctx.destination);
   gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(q.volume,t+q.fadeIn);
   gain.gain.setValueAtTime(q.volume,t+d-q.fadeOut);gain.gain.linearRampToValueAtTime(0,t+d);
   source.start(t,q.trim,d);
  }
  const b=await ctx.startRendering(),v=b.getChannelData(0);
  return events.map(([id,d,t])=>{let peak=0,sum=0,n=0;for(let i=Math.round(t*48000);i<Math.round((t+d)*48000);i++){peak=Math.max(peak,Math.abs(v[i]));sum+=v[i]*v[i];n++}return {id,peak,rms:Math.sqrt(sum/n)};});
 },{key:STORAGE,events:STROKES,total:WRITING_DURATION});
 assert(metering.every(s=>s.peak<.95&&s.rms>.015));
 console.log("17 decoded ranges; rendered RMS range",Math.min(...metering.map(s=>20*Math.log10(s.rms))).toFixed(1),Math.max(...metering.map(s=>20*Math.log10(s.rms))).toFixed(1),"dBFS; peak",20*Math.log10(Math.max(...metering.map(s=>s.peak))));
 assert.deepEqual(errors,[]);
 await page.evaluate(key=>{const c=JSON.parse(localStorage.getItem(key));c.cues["write.1037"].volume=3.21;localStorage.setItem(key,JSON.stringify(c));},STORAGE);
 await page.reload();await page.waitForTimeout(1000);
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).cues["write.1037"].volume,STORAGE),3.21);
 console.log("One-time seed respects future manual edits. Music and garden preserved.");
}finally{await browser.close()}
