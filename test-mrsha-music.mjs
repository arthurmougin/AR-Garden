import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {defaults,MR_DURATION,MR_PERFORMANCE_DURATION,PREVIEWS} from "./src/sound/sound-catalog.js";
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
assert.equal(defaults().cues["mrsha.music"].duration,0);
assert.equal(defaults().cues["mrsha.music"].spatial,false);
assert.equal(defaults().cues["mrsha.music"].loop,false);
assert.deepEqual(PREVIEWS.Mrsha.events[0],[0,"mrsha.music",MR_PERFORMANCE_DURATION]);
const browser=await playwright.chromium.launch({headless:true,args:["--enable-webgl","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.locator(".cue").filter({hasText:"Mrsha background music"}).click();
 assert.ok((await page.locator("#inspector .sub").textContent()).includes(MR_PERFORMANCE_DURATION.toFixed(2)+"s visual cue"));
 // A silent, non-musical 30-second test-only fixture. No external soundtrack.
 const rate=22050,n=rate*30,wav=Buffer.alloc(44+n*2);wav.write("RIFF",0);wav.writeUInt32LE(36+n*2,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);
 await page.locator("#audio-file").setInputFiles({name:"mrsha-music-test.wav",mimeType:"audio/wav",buffer:wav});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1"))?.cues["mrsha.music"]?.asset);
 await page.locator("#timeline-tab").click();await page.locator("#scene").selectOption("Mrsha");
 assert.equal(await page.locator(".track").first().locator(".track-name").textContent(),"Mrsha background music");
 await page.locator("#seek").evaluate(el=>{el.value="12";el.dispatchEvent(new Event("input",{bubbles:true}));});
 await page.locator("#play").click();
 await page.waitForFunction(()=>[...document.querySelectorAll(".log-entry")].some(el=>el.textContent.includes("Mrsha background music")&&el.textContent.includes("trigger")));
 await page.locator("#stop").click();
 await page.locator("#live-tab").click();await page.locator("#load-app").click();const app=page.frameLocator("iframe");
 await page.waitForFunction(()=>document.querySelector("#event-log").textContent.includes("connected"),null,{timeout:15000});
 const frame=page.frames().find(f=>f.url().includes("soundLab=1"));
 await frame.evaluate(async()=>{const resource=performance.getEntriesByType("resource").find(e=>new URL(e.name).pathname.endsWith("/src/sound/sound-preview.js"));if(!resource)throw Error("Preview module not loaded");const {engine}=await import(resource.name);window.__musicCalls=[];const play=engine.play.bind(engine);engine.play=(id,options)=>{if(id==="mrsha.music")window.__musicCalls.push(options);return play(id,options);};});
 await page.locator('[data-jump="prologue"]').click();await app.locator("#dream").waitFor({state:"visible"});await app.locator("#mute").click();
 await page.locator('[data-jump="door"]').click();await app.locator("#ready").waitFor({state:"visible",timeout:35000});
 // Door placement is intentionally silent; ready stage replaces the retired solidification event.
 await page.getByRole("button",{name:"Replay related visual",exact:true}).click();
 try{await frame.waitForFunction(()=>window.__musicCalls.length>0,null,{timeout:25000});}catch(e){console.log("Live event log",await page.locator("#event-log").textContent());throw e;}
 let calls=await frame.evaluate(()=>window.__musicCalls);assert.ok(calls[0].offset<.5,JSON.stringify(calls));assert.equal(calls[0].duration,MR_PERFORMANCE_DURATION);
 const jump=seconds=>page.evaluate(seconds=>document.querySelector("iframe").contentWindow.postMessage({type:"garden-sound-jump",action:"mrsha",seconds},location.origin),seconds);
 await jump(12);
 await frame.waitForFunction(()=>window.__musicCalls.some(q=>q.offset>=11.5&&q.offset<13),null,{timeout:10000});
 await jump(MR_PERFORMANCE_DURATION-.4);
 await frame.waitForFunction(()=>window.__musicCalls.some(q=>q.offset>23),null,{timeout:10000});
 await frame.waitForFunction(()=>window.__musicCalls.slice(1).some(q=>q.offset<.5),null,{timeout:10000});
 assert.deepEqual(errors,[]);
 console.log("Mrsha music: assignment, timeline scrubbing, animation start, seek offset and repeat at natural loop verified.");
}finally{await browser.close();}
