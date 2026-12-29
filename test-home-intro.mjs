import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {defaults,normalize,HOME_REVEALS} from "./src/sound/sound-catalog.js";
const require=createRequire(import.meta.url);
let playwright;try{playwright=require("playwright");}catch{playwright=require("../AR-Garden-gaussian/node_modules/playwright");}
assert.equal(HOME_REVEALS.length,5);
assert.equal(defaults().homeIntro.title.fade,1.4);
assert.equal(normalize({homeIntro:{title:{start:-3,fade:100}}}).homeIntro.title.start,0);
assert.equal(normalize({homeIntro:{title:{start:-3,fade:100}}}).homeIntro.title.fade,8);
const browser=await playwright.chromium.launch({headless:true,args:["--enable-webgl","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.addInitScript(()=>{if(!localStorage.getItem("ar-garden-sound-lab-v1"))localStorage.setItem("ar-garden-sound-lab-v1",JSON.stringify({cues:{menu:{}},master:.85}));});
 await page.goto("http://127.0.0.1:5197/sound-lab.html");
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ar-garden-sound-lab-v1")).cues.theme?.name?.includes("Main Theme"),null,{timeout:15000});
 await page.locator(".cue").filter({hasText:"App theme / background music"}).click();
 const value=async(id,v)=>{const input=page.locator(id);await input.fill(String(v));await input.press("Tab");};
 assert.equal(await page.locator(".home-intro-grid input").count(),10);
 await value("#intro-title-start",.15);await value("#intro-title-fade",.5);
 await page.locator("#undo").click();assert.equal(await page.locator("#intro-title-fade").inputValue(),"1.4");
 await page.locator("#redo").click();assert.equal(await page.locator("#intro-title-fade").inputValue(),"0.5");
 await value("#intro-subtitle-start",.65);await value("#intro-subtitle-fade",.4);
 await value("#intro-spoiler-start",1.3);await value("#intro-spoiler-fade",.4);
 await value("#intro-actions-start",2.0);await value("#intro-actions-fade",.4);
 await value("#intro-credits-start",2.7);await value("#intro-credits-fade",.4);
 await value("#num-delay",.4);
 await page.locator("#home-intro-timeline").click();
 assert.equal(await page.locator("#scene").inputValue(),"Music");
 assert.equal(await page.locator(".home-visual-track").count(),5);
 let clip=await page.locator(".home-visual-track").first().locator(".clip").getAttribute("style");
 assert.ok(clip.includes("1.83"),clip);
 await page.locator(".home-visual-track").nth(2).click();
 assert.equal(await page.locator("#intro-spoiler-start").inputValue(),"1.3");
 await page.reload();await page.locator(".cue").filter({hasText:"App theme / background music"}).click();
 assert.equal(await page.locator("#intro-credits-start").inputValue(),"2.7");
 await page.getByRole("button",{name:"Replay intro",exact:true}).first().click();
 await page.locator("#load-app").click();
 const app=page.frameLocator("iframe");
 await app.locator("#audio-enable").waitFor({state:"visible"});
 await app.locator("#audio-enable").click();await app.locator("#audio-choice").waitFor({state:"hidden"});
 const timings=await app.locator("#warning").evaluate(home=>{
  const h=getComputedStyle(home),offset=parseFloat(h.getPropertyValue("--home-intro-offset"));
  const ids=["title","subtitle","spoiler","actions","credits"];
  return {offset,items:ids.map(id=>{const el=home.querySelector('[data-home-reveal="'+id+'"]'),s=getComputedStyle(el);return {id,start:parseFloat(s.animationDelay),fade:parseFloat(s.animationDuration)}})};
 });
 assert.ok(timings.offset>.1&&timings.offset<.6,JSON.stringify(timings));
 for(const [i,t] of timings.items.entries()){const expected=[.15,.65,1.3,2,2.7][i],fade=[.5,.4,.4,.4,.4][i];assert.ok(Math.abs((t.start-timings.offset)-expected)<.025,JSON.stringify(t));assert.equal(t.fade,fade);}
 assert.equal(await app.locator("#accept").isVisible(),false);
 await app.locator("#warning-title").waitFor({state:"visible"});
 await app.locator("#accept").waitFor({state:"visible"});
 await app.locator("#accept").click();await app.locator("#setup").waitFor({state:"visible"});
 await page.locator('[data-jump="intro"]').click();await app.locator("#audio-silent").waitFor({state:"visible"});await app.locator("#audio-silent").click();await app.locator("#audio-choice").waitFor({state:"hidden"});
 assert.equal(await app.locator("#warning").evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue("--home-intro-offset"))),0);
 await app.locator("#warning-title").waitFor({state:"visible"});
 assert.equal(await app.locator("#warning-title").evaluate(el=>parseFloat(getComputedStyle(el).animationDelay)),.15);
 // Keep the user's mix untouched: only the isolated test profile is edited.
 await page.locator("#home-intro-reset").click();assert.equal(await page.locator("#intro-title-fade").inputValue(),"1.4");assert.equal(await page.locator("#intro-credits-start").inputValue(),"7.25");
 assert.deepEqual(errors,[]);
 console.log("Intro visual timing: persisted controls, undo/redo, reset, timeline markers, scheduled audio offset, silent timing and reveal order verified.");
}finally{await browser.close();}
