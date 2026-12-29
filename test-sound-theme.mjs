import {createRequire} from "node:module";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
const browser=await playwright.chromium.launch({headless:true,args:["--enable-webgl","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.addInitScript(()=>{if(!localStorage.getItem("ar-garden-sound-lab-v1"))localStorage.setItem("ar-garden-sound-lab-v1",JSON.stringify({cues:{menu:{asset:"legacy-ambience-test",name:"former-menu.wav",volume:.41}},master:.85}));});
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).cues.theme?.name?.includes("Main Theme"),null,{timeout:15000});
 const cfg=await page.evaluate(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")));
 assert.equal(cfg.cues.theme.volume,.32);assert.equal(cfg.cues.theme.loop,true);assert.equal(cfg.cues.theme.spatial,false);
 assert.equal(cfg.cues.menu.asset,"legacy-ambience-test");assert.equal(cfg.cues.menu.name,"former-menu.wav");assert.equal(cfg.cues.menu.volume,.41);assert.equal(cfg.buses.Music,1);
 assert.equal(await page.locator(".cue").filter({hasText:"Menu ambience"}).count(),0);
 // The Prologue timeline shows the conditional transition, not a new theme cue.
 await page.locator(".cue").filter({hasText:"App theme / background music"}).click();
 await page.locator("#num-fadeOut").fill("1.15");await page.locator("#num-fadeOut").press("Tab");
 await page.locator("#timeline-tab").click();await page.locator("#scene").selectOption("Prologue");
 assert.equal(await page.locator(".theme-transition-track").count(),1);
 assert.match(await page.locator(".theme-fade-clip").getAttribute("title"),/1.15s fade/);
 await page.locator(".theme-transition-track").click();assert.equal(await page.locator("#num-fadeOut").inputValue(),"1.15");
 await page.locator("#play").click();await page.waitForTimeout(500);await page.locator("#stop").click();
 assert.equal(await page.locator("#event-log").getByText(/App theme.*trigger/).count(),0);
 await page.locator("#live-tab").click();await page.locator("#load-app").click();
 const app=page.frameLocator("iframe");
 await app.locator("#audio-enable").waitFor({state:"visible"});
 assert.equal(await app.locator("#warning-title").isVisible(),false);assert.equal(await app.locator("#audio-enable").isVisible(),true);assert.equal(await app.locator("#audio-silent").isVisible(),true);
 await app.locator("#audio-silent").click();await app.locator("#audio-choice").waitFor({state:"hidden"});await app.locator("#warning-title").waitFor({state:"visible"});
 assert.equal(await app.locator("#home-mute").getAttribute("aria-pressed"),"false");
 assert.equal(await page.locator("#event-log").getByText(/App theme.*trigger/).count(),0);
 await app.locator("#home-mute").click();
 await page.locator("#event-log").getByText(/App theme.*trigger/).waitFor({timeout:15000});
 await app.locator("#accept").click();await app.locator("#setup").waitFor({state:"visible"});
 const frame=page.frames().find(f=>f.url().includes("soundLab=1"));
 await frame.evaluate(async()=>{const resource=performance.getEntriesByType("resource").find(e=>new URL(e.name).pathname.endsWith("/src/sound/sound-preview.js"));const {engine}=await import(resource.name);window.__themeEngine=engine;});
 await frame.waitForFunction(()=>window.__themeEngine.voices.has("theme"));
 await frame.evaluate(()=>{const e=window.__themeEngine,voice=e.voices.get("theme"),stop=e.stop.bind(e);window.__themeStopAt=null;window.__themeEndAt=null;voice.source.addEventListener("ended",()=>window.__themeEndAt=e.ctx.currentTime);e.stop=(id,fade,clear)=>{if(id==="theme"&&e.voices.has("theme"))window.__themeStopAt=e.ctx.currentTime;return stop(id,fade,clear);};});
 await app.locator("#begin").click();await app.locator("#dream").waitFor({state:"visible"});
 await page.locator("#event-log").getByText(/App theme.*fade out.*1.15s/).waitFor();
 await frame.waitForFunction(()=>window.__themeEndAt!==null&&window.__themeStopAt!==null);
 const fadeElapsed=await frame.evaluate(()=>window.__themeEndAt-window.__themeStopAt);
 assert.ok(fadeElapsed>=1.10&&fadeElapsed<1.6,"Actual fade duration "+fadeElapsed);
 assert.equal(await frame.evaluate(()=>window.__themeEngine.voices.has("theme")),false);
 assert.equal(await page.locator("#event-log").getByText(/App theme.*trigger/).count(),1);
 assert.equal(await app.locator("#mute").getAttribute("aria-pressed"),"true");
 await app.locator("#mute").click();assert.equal(await app.locator("#mute").getAttribute("aria-pressed"),"false");
 await app.locator("#mute").click();await app.locator("#mute").waitFor({state:"visible"});
 await page.waitForTimeout(250);assert.equal(await page.locator("#event-log").getByText(/App theme.*trigger/).count(),1);
 assert.equal(await frame.evaluate(()=>window.__themeEngine.voices.has("theme")),false);
 // Returning to the menu starts the theme again.
 await page.locator('[data-jump="home"]').click();await app.locator("#warning-title").waitFor({state:"visible"});
 await page.waitForFunction(()=>[...document.querySelectorAll("#event-log .log-entry")].filter(x=>/App theme.*trigger/.test(x.textContent)).length===2);
 // Reload the preview and test direct opt-in as well.
 await page.locator("#unload-app").click();await page.locator("#load-app").click();
 await app.locator("#audio-enable").waitFor({state:"visible"});
 await app.locator("#audio-enable").click();
 await app.locator("#audio-choice").waitFor({state:"hidden"});
 assert.equal(await app.locator("#home-mute").getAttribute("aria-pressed"),"true");
 assert.equal(await app.locator("#audio-choice").isVisible(),false);
 await page.waitForFunction(()=>[...document.querySelectorAll("#event-log .log-entry")].filter(x=>/App theme.*trigger/.test(x.textContent)).length>=3);
 await page.locator('[data-jump="intro"]').click();
 await app.locator("#audio-choice").waitFor({state:"visible"});
 assert.equal(await app.locator("#warning-title").isVisible(),false);
 await app.locator("#audio-enable").click();
 await app.locator("#audio-choice").waitFor({state:"hidden"});
 await app.locator("#warning-title").waitFor({state:"visible"});
 // Confirm the opening dialog is usable on a stand-alone mobile-size page.
 const mobile=await browser.newPage({viewport:{width:390,height:700}});
 await mobile.goto("http://127.0.0.1:5197/?soundLab=1");
 await mobile.locator("#audio-silent").click();await mobile.locator("#warning-title").waitFor({state:"visible"});
 await mobile.close();
 assert.equal(await page.locator("#event-log").getByText(/Menu ambience/).count(),0);
 assert.deepEqual(errors,[]);
 console.log("Legacy ambience preserved without playback, theme migration, first-screen opt-in, silent mode, menu playback, actual prologue fade-out, no prologue restart, return-home restart, mute/re-enable verified.");
}finally{await browser.close();}
