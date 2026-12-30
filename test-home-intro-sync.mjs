import {createRequire} from "node:module";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
const browser=await playwright.chromium.launch({headless:true,args:["--enable-webgl","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:5197/?soundLab=1");
 // Isolated browser profile, silent WAV fixture. No user soundtrack is copied,
 // edited, or overwritten by this regression test.
 await page.evaluate(async()=>{
  const {putAudio}=await import("/src/sound/sound-engine.js");
  const rate=22050,n=rate*2,wav=new Uint8Array(44+n*2),dv=new DataView(wav.buffer);
  for(const [offset,label] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]])wav.set(new TextEncoder().encode(label),offset);
  dv.setUint32(4,36+n*2,true);dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,rate,true);dv.setUint32(28,rate*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);dv.setUint32(40,n*2,true);
  await putAudio(new File([wav],"intro-test.wav",{type:"audio/wav"}),"intro-test");
  localStorage.setItem("ar-garden-sound-lab-v1",JSON.stringify({cues:{theme:{asset:"intro-test",name:"intro-test.wav",delay:.2}},homeIntro:{title:{start:.1,fade:.6},actions:{start:3,fade:.8},credits:{start:4,fade:.8}}}));
 });
 async function setup(mode){
  await page.reload();await page.locator("#audio-enable").waitFor({state:"visible"});
  await page.evaluate(async mode=>{
   const resource=performance.getEntriesByType("resource").find(e=>new URL(e.name).pathname.endsWith("/src/sound/sound-preview.js"));
   const {engine}=await import(resource.name);
   window.__introEngine=engine;
   const decode=engine.decode.bind(engine);
   window.__decodeRequested=false;
   const gate=new Promise(resolve=>window.__releaseTheme=resolve);
   engine.decode=async asset=>{
    if(asset==="intro-test"){
     window.__decodeRequested=true;
     if(mode==="fail")throw Error("Simulated decode failure");
     await gate;
    }
    return decode(asset);
   };
   window.__restoreDecode=()=>engine.decode=decode;
  },mode);
 }
 const prompt=page.locator("#audio-choice"),title=page.locator("#warning-title"),enable=page.locator("#audio-enable"),silent=page.locator("#audio-silent");
 await setup("slow");
 await enable.click();await page.waitForFunction(()=>window.__decodeRequested);
 await page.waitForTimeout(2600); // exceeds the old two-second race
 assert.equal(await prompt.isVisible(),true);assert.equal(await title.isVisible(),false);assert.equal(await silent.isEnabled(),true);
 await page.evaluate(()=>window.__releaseTheme());
 await prompt.waitFor({state:"hidden"});await page.waitForFunction(()=>window.__introEngine.voices.has("theme"));
 await title.waitFor({state:"visible"});
 const sample=()=>page.evaluate(()=>{
  const e=window.__introEngine,voice=e.voices.get("theme"),el=document.getElementById("warning-title");
  const anim=el.getAnimations().find(a=>a.animationName==="home-intro-reveal");
  const revealStart=e.config.homeIntro.title.start;
  const visual=anim.currentTime/1000-parseFloat(getComputedStyle(el).animationDelay)+revealStart;
  return {time:anim.currentTime,visual,audio:voice?e.ctx.currentTime-voice.start:null};
 });
 const first=await sample();assert.ok(Math.abs(first.visual-first.audio)<.15,JSON.stringify(first));
 // Simulate an interrupted audio output clock while the visual page remains active.
 await page.evaluate(()=>window.__introEngine.ctx.suspend());
 await page.waitForTimeout(100);const paused=await sample();
 await page.waitForTimeout(400);const still=await sample();assert.ok(Math.abs(paused.time-still.time)<30,JSON.stringify({paused,still}));
 await page.evaluate(()=>window.__introEngine.ctx.resume());
 await page.waitForTimeout(250);const resumed=await sample();assert.ok(resumed.time>still.time+100,JSON.stringify({still,resumed}));
 assert.ok(Math.abs(resumed.visual-resumed.audio)<.15,JSON.stringify(resumed));
 // Muting must finish the intro without a frozen button or reset.
 await page.locator("#home-mute").click();const muteAt=await sample();await page.waitForTimeout(300);const muted=await sample();assert.ok(muted.time>muteAt.time+150);
 await page.locator("#accept").waitFor({state:"visible"});
 console.log("Slow decode, audio-clock reveal, suspended/resumed clock, and mute continuation verified.");
 await setup("slow");
 await enable.click();await page.waitForFunction(()=>window.__decodeRequested);
 await silent.click();await prompt.waitFor({state:"hidden"});
 await page.evaluate(()=>window.__releaseTheme());await page.waitForTimeout(450);
 assert.equal(await page.evaluate(()=>window.__introEngine.running||window.__introEngine.voices.has("theme")),false);
 assert.equal(await page.locator("#home-mute").getAttribute("aria-pressed"),"false");
 await title.waitFor({state:"visible"});
 console.log("Silent cancellation prevents a late theme.");
 await setup("fail");
 await enable.click();await page.locator("#audio-choice-status").waitFor({state:"visible"});
 assert.equal(await prompt.isVisible(),true);assert.equal(await title.isVisible(),false);
 assert.equal(await enable.isEnabled(),true);assert.equal(await silent.isEnabled(),true);
 await page.evaluate(()=>window.__restoreDecode());await enable.click();await prompt.waitFor({state:"hidden"});
 assert.equal(await page.evaluate(()=>window.__introEngine.voices.has("theme")),true);
 console.log("Decode failure stays at prompt and successful retry starts music before revealing home.");
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
